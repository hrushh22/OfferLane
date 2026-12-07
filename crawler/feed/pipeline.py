"""Fetches boards, compares with the previous run, and writes feed shards and the history log."""

import gzip
import json
import re
import time
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pyarrow as pa
import pyarrow.parquet as pq

from feed import connectors, enrich
from feed.connectors import CONNECTORS, Posting

# Raise this when the way jobs are read changes, so that unchanged boards are read again.
RULES = 5

HN_SEARCH = (
    "https://hn.algolia.com/api/v1/search_by_date?query=%22Ask%20HN%3A%20Who%20is%20hiring%22"
    "&tags=story,author_whoishiring&hitsPerPage=1"
)

# Shard name -> upper age limit in hours. A job sits in the first shard whose limit it is under.
SHARDS = (("h1", 1), ("h24", 24), ("h48", 48), ("d7", 168), ("d30", 720))
# Internships and new-grad roles open months ahead and stay open, so those still open past 30 days go here.
EARLY = "early"
HISTORY = pa.schema(
    [(n, pa.string()) for n in ("at", "event", "id", "company", "title", "location", "posted_at", "first_seen")]
)


@dataclass(frozen=True)
class Board:
    source: str
    token: str
    company: str
    # Boards found through other job lists, not chosen by hand: only their tech roles are kept.
    tech_only: bool = False

    @property
    def key(self) -> str:
        return f"{self.source}:{self.token}"


def stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s]


def repeated(texts: list[str]) -> frozenset[str]:
    """Sentences that a company puts in many of its ads: they describe the company, not the role."""
    if len(texts) < 8:
        return frozenset()
    counts = Counter(s for text in texts for s in set(sentences(text)) if len(s) >= 30)
    return frozenset(s for s, n in counts.items() if n >= max(4, len(texts) * 0.25))


def to_job(board: Board, p: Posting, first_seen: str, common: frozenset[str] = frozenset()) -> dict | None:
    # Boards sometimes send null where text is expected.
    p = replace(p, **{f: str(getattr(p, f) or "") for f in ("key", "title", "url", "location", "posted_at", "text")})
    kind = enrich.family(p.title)
    if not enrich.in_scope(p.location, p.remote) or (board.tech_only and not kind):
        return None
    text = enrich.plain(p.text)
    low, high = p.salary if p.salary != (0, 0) else enrich.salary(text)
    role = " ".join(s for s in sentences(text) if s not in common)
    return {
        "id": f"{board.key}:{p.key}",
        "source": board.source,
        "company": p.company or board.company,
        "title": p.title.strip(),
        "url": p.url,
        "location": p.location.strip(),
        "remote": p.remote or "remote" in p.location.lower(),
        "seniority": enrich.seniority(p.title.strip()),
        "family": kind,
        "salaryMin": low,
        "salaryMax": high,
        "skills": enrich.skills(f"{p.title} {role}"),
        # From the full text: a company-wide statement counts too.
        "visa": enrich.visa(text),
        # A short extract only: the full description stays on the company's own page.
        "snippet": (role or text)[:280],
        "postedAt": p.posted_at,
        "firstSeen": first_seen,
    }


# Workday's careers sites throttle by caller across all companies, so they are read one request at a time.
WORKDAY_BUDGET = 150  # sites per run; the ones checked longest ago go first
WORKDAY_PAUSE = 2.0  # seconds between requests
WORKDAY_PAGES = 1  # the newest 20 roles of a site on each visit


def fetch_workdays(client: httpx.Client, boards: list[Board], state: dict) -> dict[str, tuple]:
    """Reads Workday sites one after another. Some companies refuse unknown callers, so one refusal only skips that
    site; three in a row mean Workday is throttling this caller, and the rest wait for the next run."""
    known = state.get("boards", {})
    order = sorted(boards, key=lambda b: known.get(b.key, {}).get("checked", ""))
    results: dict[str, tuple] = {}
    refused = 0
    for i, board in enumerate(order):
        if refused >= 3 or i >= WORKDAY_BUDGET:
            results[board.key] = ("resting", None, "")
            continue
        results[board.key] = fetch_workday(client, board)
        refused = refused + 1 if results[board.key][0] == "rate limited" else 0
        time.sleep(WORKDAY_PAUSE)
    return results


def fetch_workday(client: httpx.Client, board: Board) -> tuple[str, list[Posting] | None, str]:
    """Pages through a Workday site's newest roles. A refusal ("too many requests") skips the site this time."""
    tenant, wd, site = board.token.split("|")
    api = f"https://{tenant}.{wd}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs"
    pages: list[dict] = []
    try:
        for page in range(WORKDAY_PAGES):
            res = client.post(api, json={"appliedFacets": {}, "limit": 20, "offset": page * 20, "searchText": ""})
            if res.status_code == 429:
                return "rate limited", None, ""
            res.raise_for_status()
            pages.append(res.json())
            if len(pages[-1].get("jobPostings") or []) < 20 or (page + 1) * 20 >= pages[-1].get("total", 0):
                return "ok", connectors.workday(pages, board.token), ""
            time.sleep(1)
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        return f"{type(error).__name__}: {str(error)[:120]}", None, ""
    return "partial", connectors.workday(pages, board.token), ""


def fetch(client: httpx.Client, board: Board, etag: str) -> tuple[str, list[Posting] | None, str]:
    """Returns (status, postings, etag). Status is "ok", "unchanged" or an error message."""
    if board.source == "workday":
        return fetch_workday(client, board)
    url, read = CONNECTORS[board.source]
    headers = {"If-None-Match": etag} if etag else {}
    for attempt in range(3):
        try:
            if board.source == "hn":
                found = client.get(HN_SEARCH).raise_for_status().json()["hits"]
                url = url.format(token=found[0]["objectID"])
            res = client.get(url.format(token=board.token), headers=headers)
            if res.status_code == 304:
                return "unchanged", None, etag
            if res.status_code == 429 or res.status_code >= 500:
                time.sleep(2**attempt * 2)
                continue
            res.raise_for_status()
            return "ok", read(res.json(), board.token), res.headers.get("etag", "")
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            problem = f"{type(error).__name__}: {str(error)[:120]}"
            if not isinstance(error, httpx.TransportError):
                return problem, None, etag
    return "gave up after retries", None, etag


def merge(state: dict, boards: list[Board], results: list, now: datetime) -> tuple[dict, list[dict], dict]:
    """New state, history events and a per-board report. A board that failed keeps its previous jobs."""
    at = stamp(now)
    new_state: dict = {"rules": RULES, "boards": {}}
    events: list[dict] = []
    report: dict = {}

    def event(kind: str, job: dict) -> None:
        record = {"at": at, "event": kind, "posted_at": job["postedAt"], "first_seen": job["firstSeen"]}
        events.append(record | {name: job[name] for name in ("id", "company", "title", "location")})

    for board, (status, postings, etag) in zip(boards, results, strict=True):
        old = state.get("boards", {}).get(board.key)
        before: dict = (old or {}).get("jobs", {})
        jobs = before
        if postings is not None:
            mark = len(events)
            try:
                jobs = {}
                common = repeated([enrich.plain(p.text) for p in postings])
                for p in postings:
                    known = before.get(f"{board.key}:{p.key}")
                    job = to_job(board, p, known["firstSeen"] if known else at, common)
                    if job:
                        jobs[job["id"]] = job
                        if not known:
                            # On a board's first crawl every job is merely "found", not newly opened.
                            event("opened" if old else "found", job)
                if status == "partial":
                    # Only the newest pages were read: older roles are kept for 30 days, not called closed.
                    for key in before.keys() - jobs.keys():
                        when = before[key]["postedAt"] or before[key]["firstSeen"]
                        if when and (now - datetime.fromisoformat(when.replace("Z", "+00:00"))).days < 30:
                            jobs[key] = before[key]
                else:
                    for gone in before.keys() - jobs.keys():
                        event("closed", before[gone])
            except Exception as error:  # one board's odd data must not stop the whole feed
                del events[mark:]
                jobs, postings, etag = before, None, (old or {}).get("etag", "")
                status = f"unreadable: {type(error).__name__}: {str(error)[:100]}"
        checked = at if status in ("ok", "unchanged", "partial") else (old or {}).get("checked", "")
        # A board first seen while it was failing has no baseline yet.
        if old or postings is not None:
            new_state["boards"][board.key] = {
                "etag": etag,
                "checked": checked,
                "baseline": (old or {}).get("baseline", at),
                "jobs": jobs,
            }
        report[board.key] = {"status": status, "open": len(jobs), "checked": checked}
    return new_state, events, report


def age_hours(job: dict, baseline: str, now: datetime) -> float | None:
    """Age from the board's posting time, else from first sight. Unknown for undated jobs found on the first crawl."""
    when = job["postedAt"] or (job["firstSeen"] if job["firstSeen"] != baseline else "")
    if not when:
        return None
    return max(0.0, (now - datetime.fromisoformat(when.replace("Z", "+00:00"))).total_seconds() / 3600)


def _words(text: str) -> frozenset[str]:
    return frozenset(re.findall(r"[a-z0-9+#]+", text.lower()))


def _jaccard(a: frozenset, b: frozenset) -> float:
    return len(a & b) / len(a | b) if a or b else 1.0


def _shingles(text: str) -> frozenset[tuple[str, ...]]:
    words = re.findall(r"[a-z0-9+#]+", text.lower())
    return frozenset(zip(words, words[1:], words[2:], strict=False)) or frozenset({tuple(words)})


def near_duplicate(a: dict, b: dict) -> bool:
    """Same company, a near-identical title, the same place and the same opening text.

    Exact comparison is enough here: it only runs between jobs of one company that already share
    most of their title words, so the groups are small.
    """
    if a["company"].lower() != b["company"].lower():
        return False
    if _jaccard(_words(a["title"]), _words(b["title"])) < 0.7:
        return False
    place = _words(a["location"]) & _words(b["location"])
    if not place and not (a["remote"] and b["remote"]):
        return False
    return _jaccard(_shingles(a["snippet"]), _shingles(b["snippet"])) >= 0.7


def boilerplate(jobs: dict) -> set[str]:
    """Skills found in most of a company's postings come from its standard text, not from the role."""
    if len(jobs) < 15:
        return set()
    counts = Counter(skill for job in jobs.values() for skill in job["skills"])
    return {skill for skill, n in counts.items() if n > len(jobs) * 0.5}


# Turns jobs into one vector each, in order, as raw int8 bytes.
Embed = Callable[[list[dict]], bytes]


H1B = json.loads((Path(__file__).parent / "h1b.json").read_text())


def write_shards(state: dict, report: dict, out: Path, now: datetime, embed: Embed | None = None) -> dict:
    shards: dict[str, list] = {name: [] for name, _ in SHARDS} | {EARLY: []}
    seen: set = set()
    by_company: dict[tuple[str, str], list[dict]] = {}
    for entry in state["boards"].values():
        common = boilerplate(entry["jobs"])
        for job in entry["jobs"].values():
            in_title = set(enrich.skills(job["title"]))
            job = job | {"skills": [s for s in job["skills"] if s not in common or s in in_title]}
            if filings := H1B.get(enrich.employer_key(job["company"])):
                job["h1b"] = filings
            age = age_hours(job, entry["baseline"], now)
            name = next((n for n, limit in SHARDS if age is not None and age < limit), None)
            if not name and job["seniority"] in ("intern", "new-grad", "junior"):
                name = EARLY
            # The same opening listed twice (or on two boards) is shown once.
            same = (job["company"].lower(), job["title"].lower(), job["location"].lower())
            if not name or same in seen:
                continue
            seen.add(same)
            # The same role reposted with a reworded title or place is shown once.
            peers = by_company.setdefault((name, job["company"].lower()), [])
            if not any(near_duplicate(job, o) for o in peers):
                peers.append(job)
                shards[name].append(job)
    out.mkdir(parents=True, exist_ok=True)
    for name, jobs in shards.items():
        jobs.sort(key=lambda j: (j["postedAt"] or j["firstSeen"], j["id"]), reverse=True)
        body = json.dumps(jobs, separators=(",", ":")).encode()
        (out / f"{name}.json.gz").write_bytes(gzip.compress(body, mtime=0))
    vectors = False
    if embed:
        try:
            for name, jobs in shards.items():
                (out / f"{name}.vec").write_bytes(embed(jobs))
            vectors = True
        except Exception as error:  # the feed is still useful without them
            print(f"No job vectors this run: {type(error).__name__}: {error}")
    index = {
        "generatedAt": stamp(now),
        "shards": {name: len(jobs) for name, jobs in shards.items()},
        "open": sum(len(e["jobs"]) for e in state["boards"].values()),
        "checked": {key: r["checked"] for key, r in report.items()},
        "vectors": vectors,
        "failed": sorted(
            k for k, r in report.items() if r["status"] not in ("ok", "unchanged", "partial", "resting", "rate limited")
        ),
    }
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    return index


def write_history(events: list[dict], path: Path) -> None:
    """Appends metadata-only events to a Parquet file, one file per day."""
    if not events:
        return
    table = pa.Table.from_pylist(events, schema=HISTORY)
    if path.exists():
        table = pa.concat_tables([pq.read_table(path, schema=HISTORY), table])
    path.parent.mkdir(parents=True, exist_ok=True)
    pq.write_table(table, path, compression="zstd")


def run(
    boards: list[Board], state_dir: Path, out: Path, client: httpx.Client, now: datetime, embed: Embed | None = None
) -> dict:
    state_file = state_dir / "state.json.gz"
    state = json.loads(gzip.decompress(state_file.read_bytes())) if state_file.exists() else {}
    current = state.get("rules") == RULES
    etags = {k: v.get("etag", "") for k, v in state.get("boards", {}).items()} if current else {}
    with ThreadPoolExecutor(max_workers=16) as pool:
        slow = pool.submit(fetch_workdays, client, [b for b in boards if b.source == "workday"], state)
        fast = [b for b in boards if b.source != "workday"]
        found = dict(
            zip((b.key for b in fast), pool.map(lambda b: fetch(client, b, etags.get(b.key, "")), fast), strict=True)
        )
        found |= slow.result()
    results = [found[b.key] for b in boards]
    new_state, events, report = merge(state, boards, results, now)
    if not any(r["status"] in ("ok", "unchanged", "partial") for r in report.values()):
        raise RuntimeError("Every board failed, so the previous feed is left in place.")
    index = write_shards(new_state, report, out, now, embed)
    write_history(events, state_dir / f"events-{now:%Y-%m-%d}.parquet")
    state_dir.mkdir(parents=True, exist_ok=True)
    state_file.write_bytes(gzip.compress(json.dumps(new_state, separators=(",", ":")).encode()))
    return {
        **index,
        "events": len(events),
        "errors": {k: r["status"] for k, r in report.items() if k in index["failed"]},
    }

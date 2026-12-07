"""Finds company job boards through public new-grad job lists, and writes discovered.json.

The lists are read only for the employer links they contain. Each board found is then crawled directly from the
employer's own job board API, so the feed holds every open role at that company, read first-hand, and none of the
lists' own text. Run by hand from time to time:
    uv run python tools/discover.py

Before committing, delete any entry the repository's push guard rejects.
"""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from feed.pipeline import Board, fetch  # noqa: E402

LISTS = (
    "https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json",
    "https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json",
    "https://raw.githubusercontent.com/vanshb03/New-Grad-2027/dev/.github/scripts/listings.json",
)
READMES = ("https://raw.githubusercontent.com/jobright-ai/2026-Software-Engineer-New-Grad/master/README.md",)
SHORT_LINKS = re.compile(r"^https?://go\.vansh\.nyc/")
BOARD_LINKS = {
    "greenhouse": r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_app\?for=)?([A-Za-z0-9_-]+)",
    "lever": r"jobs\.lever\.co/([A-Za-z0-9_.-]+)",
    "ashby": r"jobs\.ashbyhq\.com/([A-Za-z0-9_.-]+)",
    "smartrecruiters": r"(?:jobs|careers)\.smartrecruiters\.com/([A-Za-z0-9_-]+)",
    "workable": r"apply\.workable\.com/([A-Za-z0-9_-]+)",
    # tenant, cluster and site: acme.wd5.myworkdayjobs.com/en-US/Careers
    "workday": r"([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com/(?:[a-z]{2}-[A-Z]{2}/)?([A-Za-z0-9_-]+)",
}
NOT_A_BOARD = {"embed", "jobs", "job", "api", "v1", "j"}


def links(client: httpx.Client) -> list[tuple[str, str]]:
    """(link, company) pairs from every list."""
    out = []
    for url in LISTS:
        try:
            out += [(x["url"], x.get("company_name", "")) for x in client.get(url).raise_for_status().json()]
        except (httpx.HTTPError, ValueError) as error:
            print(f"skipped {url}: {error}")
    for url in READMES:
        try:
            out += [
                (link, "") for link in re.findall(r"https?://[^\s)\"'<>]+", client.get(url).raise_for_status().text)
            ]
        except httpx.HTTPError as error:
            print(f"skipped {url}: {error}")
    short = [(link, company) for link, company in out if SHORT_LINKS.match(link)]

    def expand(pair: tuple[str, str]) -> tuple[str, str]:
        try:
            return client.head(pair[0], follow_redirects=False).headers.get("location", ""), pair[1]
        except httpx.HTTPError:
            return "", pair[1]

    with ThreadPoolExecutor(max_workers=16) as pool:
        out += list(pool.map(expand, short))
    return out


def candidates(pairs: list[tuple[str, str]]) -> dict[str, Board]:
    found: dict[str, Board] = {}
    for link, company in pairs:
        for source, pattern in BOARD_LINKS.items():
            match = re.search(pattern, link)
            if match and match.group(1).lower() not in NOT_A_BOARD:
                token = "|".join(match.groups())
                board = Board(source, token, company or match.group(1))
                found.setdefault(f"{source}:{board.token.lower()}", board)
    return found


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    chosen = {f"{b['source']}:{b['token'].lower()}" for b in json.loads((root / "companies.json").read_text())}
    with httpx.Client(timeout=30, headers={"User-Agent": "job-feed-crawler/0.1"}) as client:
        found = {k: b for k, b in candidates(links(client)).items() if k not in chosen}
        print(f"{len(found)} boards to check")
        # Workday sites are not checked here: they refuse bursts of requests.
        # The crawler reads them slowly and skips dead ones.
        with ThreadPoolExecutor(max_workers=16) as pool:
            results = list(
                pool.map(lambda b: ("ok", [b], "") if b.source == "workday" else fetch(client, b, ""), found.values())
            )
    live = [b for b, (status, postings, _) in zip(found.values(), results, strict=True) if status == "ok" and postings]
    rows = sorted(
        ({"source": b.source, "token": b.token, "company": b.company} for b in live), key=lambda r: r["company"].lower()
    )
    (root / "discovered.json").write_text("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n")
    print(f"{len(rows)} boards with open jobs written")


if __name__ == "__main__":
    main()

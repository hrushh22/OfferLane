"""One function per public job-board API: the request URL and how to read the reply."""

import html
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta


@dataclass(frozen=True)
class Posting:
    key: str
    title: str
    url: str
    location: str
    remote: bool
    posted_at: str
    text: str
    salary: tuple[int, int] = (0, 0)
    company: str = ""  # set when one board holds many companies


def iso(value: object) -> str:
    """Normalises ISO strings, "YYYY-MM-DD HH:MM:SS UTC" and epoch milliseconds to UTC ISO-8601."""
    try:
        if isinstance(value, int | float):
            moment = datetime.fromtimestamp(value / 1000, UTC)
        else:
            moment = datetime.fromisoformat(str(value).replace(" UTC", "+00:00").replace("Z", "+00:00"))
    except (ValueError, OverflowError, OSError):
        return ""
    moment = moment if moment.tzinfo else moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def greenhouse(data: dict, token: str) -> list[Posting]:
    return [
        Posting(str(j["id"]), j["title"], j["absolute_url"], (j.get("location") or {}).get("name", ""), False,
                iso(j.get("first_published")), j.get("content", ""))
        for j in data["jobs"]
    ]  # fmt: skip


def lever(data: list, token: str) -> list[Posting]:
    out = []
    for j in data:
        pay = j.get("salaryRange") or {}
        yearly = pay.get("currency") == "USD" and "year" in str(pay.get("interval", ""))
        out.append(
            Posting(j["id"], j["text"], j["hostedUrl"], (j.get("categories") or {}).get("location", ""),
                    j.get("workplaceType") == "remote", iso(j.get("createdAt")), j.get("descriptionPlain", ""),
                    (int(pay.get("min") or 0), int(pay.get("max") or 0)) if yearly else (0, 0))
        )  # fmt: skip
    return out


def ashby(data: dict, token: str) -> list[Posting]:
    return [
        Posting(j["id"], j["title"], j["jobUrl"], j.get("location", ""), bool(j.get("isRemote")),
                iso(j.get("publishedAt")),
                f"{j.get('descriptionPlain', '')} {(j.get('compensation') or {}).get('compensationTierSummary') or ''}")
        for j in data["jobs"]
        if j.get("isListed", True)
    ]  # fmt: skip


def smartrecruiters(data: dict, token: str) -> list[Posting]:
    out = []
    for j in data["content"]:
        place = j.get("location") or {}
        where = ", ".join(str(place[k]) for k in ("city", "region", "country") if place.get(k))
        if place.get("country") == "us":
            where += ", United States"
        out.append(
            Posting(j["id"], j["name"], f"https://jobs.smartrecruiters.com/{token}/{j['id']}", where,
                    bool(place.get("remote")), iso(j.get("releasedDate")), "")
        )  # fmt: skip
    return out


def workable(data: dict, token: str) -> list[Posting]:
    return [
        Posting(j["shortcode"], j["title"], j["url"],
                ", ".join(j[k] for k in ("city", "state", "country") if j.get(k)), bool(j.get("telecommuting")),
                iso(j.get("published_on")), j.get("description", ""))
        for j in data["jobs"]
    ]  # fmt: skip


def recruitee(data: dict, token: str) -> list[Posting]:
    return [
        Posting(str(j["id"]), j["title"], j["careers_url"], j.get("location", ""), bool(j.get("remote")),
                iso(j.get("published_at") or j.get("created_at")), j.get("description", ""))
        for j in data["offers"]
    ]  # fmt: skip


NOT_A_ROLE = re.compile(r"(on-?site|remote|hybrid|full[- ]?time|part[- ]?time|intern(s|ship)?|visa|us only)\b", re.I)


def hn_hiring(thread: dict, token: str) -> list[Posting]:
    """Top-level comments of an "Ask HN: Who is hiring?" thread. Each starts "Company | Role | Place | ..."."""
    out = []
    for c in thread.get("children", []):
        raw = html.unescape(re.sub(r"<[^>]+>", " ", (c.get("text") or "").replace("<p>", "\n")))
        head, _, body = raw.strip().partition("\n")
        parts = [p.strip() for p in head.split("|")]
        if len(parts) < 3 or not parts[0] or len(parts[0]) > 60:
            continue
        place = next((p for p in parts[2:] if re.search(r"remote|,|\bUS\b|USA|onsite|hybrid", p, re.I)), "")
        role = next(
            (p for p in parts[1:] if p != place and 3 < len(p) < 90 and "http" not in p and not NOT_A_ROLE.match(p)), ""
        )
        if not role:
            continue
        out.append(
            Posting(str(c["id"]), role, f"https://news.ycombinator.com/item?id={c['id']}", place,
                    "remote" in head.lower(), iso(c.get("created_at")), f"{head} {body}", company=parts[0])
        )  # fmt: skip
    return out


def workday_posted(text: str, now: datetime) -> str:
    """Workday says "Posted Today", "Posted Yesterday", "Posted 3 Days Ago" or "Posted 30+ Days Ago"."""
    low = (text or "").lower()
    days = (
        0
        if "today" in low
        else 1
        if "yesterday" in low
        else int(m.group(1)) + ("+" in low)
        if (m := re.search(r"(\d+)", low))
        else None
    )
    if days is None:
        return ""
    day = (now - timedelta(days=days)).replace(hour=0, minute=0, second=0, microsecond=0)
    return day.strftime("%Y-%m-%dT%H:%M:%SZ")


def workday(pages: list[dict], token: str, now: datetime | None = None) -> list[Posting]:
    """Job list pages from a Workday careers site. The list has no description, so skills come from the title."""
    tenant, wd, site = token.split("|")
    now = now or datetime.now(UTC)
    return [
        Posting(j["externalPath"].rsplit("_", 1)[-1], j["title"], f"https://{tenant}.{wd}.myworkdayjobs.com/en-US/{site}{j['externalPath']}",
                j.get("locationsText") or "", "remote" in (j.get("locationsText") or "").lower(),
                workday_posted(j.get("postedOn", ""), now), "")
        for page in pages for j in page.get("jobPostings") or []
        if j.get("title") and j.get("externalPath")
    ]  # fmt: skip


CONNECTORS: dict[str, tuple[str, Callable]] = {
    "greenhouse": ("https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true", greenhouse),
    "lever": ("https://api.lever.co/v0/postings/{token}?mode=json", lever),
    "ashby": ("https://api.ashbyhq.com/posting-api/job-board/{token}?includeCompensation=true", ashby),
    "smartrecruiters": ("https://api.smartrecruiters.com/v1/companies/{token}/postings?limit=100", smartrecruiters),
    "workable": ("https://apply.workable.com/api/v1/widget/accounts/{token}?details=true", workable),
    # One request finds the newest thread, a second reads it (see pipeline.fetch).
    "hn": ("https://hn.algolia.com/api/v1/items/{token}", hn_hiring),
    # Read through pipeline.fetch_workday: a POST per page of 20.
    "workday": ("https://{token}", workday),
    "recruitee": ("https://{token}.recruitee.com/api/offers/", recruitee),
}

import gzip
import json
from datetime import UTC, datetime, timedelta

import httpx
import pyarrow.parquet as pq
import pytest

from feed import enrich
from feed.connectors import CONNECTORS, Posting, iso
from feed.pipeline import Board, repeated, run, to_job, write_shards

NOW = datetime(2026, 1, 10, 12, 0, tzinfo=UTC)
BOARD = Board("greenhouse", "acme", "Acme")
SCHEMA = "../packages/schema/schemas/job.json"


def posting(key: int, title: str, hours: float, location: str = "Austin, TX") -> dict:
    return {
        "id": key,
        "title": title,
        "absolute_url": f"https://example.test/{key}",
        "location": {"name": location},
        "first_published": (NOW - timedelta(hours=hours)).isoformat(),
        "content": "&lt;p&gt;We use Python and Kubernetes. Pay: $120,000 - $150,000&lt;/p&gt;",
    }


def client(jobs: list | None, status: int = 200) -> httpx.Client:
    def handle(request: httpx.Request) -> httpx.Response:
        if request.headers.get("if-none-match") == "v1" and jobs is None:
            return httpx.Response(304)
        return httpx.Response(status, json={"jobs": jobs or []}, headers={"etag": "v1"})

    return httpx.Client(transport=httpx.MockTransport(handle))


def shard(folder, name: str) -> list:
    return json.loads(gzip.decompress((folder / f"{name}.json.gz").read_bytes()))


def test_shards_by_age_and_matches_the_shared_schema(tmp_path):
    jobs = [posting(1, "Software Engineer", 0.5), posting(2, "Senior Data Engineer", 30), posting(3, "Old Role", 900),
            posting(4, "Engineer", 2, "Berlin, Germany"), posting(5, "Software Engineer Intern", 2000)]  # fmt: skip
    index = run([BOARD], tmp_path / "state", tmp_path / "out", client(jobs), NOW)
    assert index["shards"] == {"h1": 1, "h24": 0, "h48": 1, "d7": 0, "d30": 0, "early": 1}
    assert index["open"] == 4  # the Berlin job is out of scope; the old role is past 30 days and not early career
    job = shard(tmp_path / "out", "h48")[0]
    schema = json.loads(open(SCHEMA).read())
    assert set(schema["required"]) <= set(job) <= set(schema["properties"])
    assert (job["seniority"], job["salaryMin"], job["salaryMax"]) == ("senior", 120000, 150000)
    assert job["skills"] == ["Python", "Kubernetes"]


def test_marks_closed_jobs_keeps_first_seen_and_logs_events(tmp_path):
    state, out = tmp_path / "state", tmp_path / "out"
    run([BOARD], state, out, client([posting(1, "A", 1.5), posting(2, "B", 1.5)]), NOW)
    later = NOW + timedelta(hours=1)
    run([BOARD], state, out, client([posting(1, "A", 1.5), posting(3, "C", 0)]), later)
    jobs = {j["title"]: j for j in shard(out, "h24") + shard(out, "h1")}
    assert set(jobs) == {"A", "C"}
    assert jobs["A"]["firstSeen"] == "2026-01-10T12:00:00Z"
    log = pq.read_table(state / "events-2026-01-10.parquet").to_pylist()
    assert sorted((e["event"], e["title"]) for e in log) == [
        ("closed", "B"),
        ("found", "A"),
        ("found", "B"),
        ("opened", "C"),
    ]


def test_unchanged_and_failing_boards_keep_their_jobs(tmp_path):
    state, out = tmp_path / "state", tmp_path / "out"
    other = Board("greenhouse", "other", "Other")
    run([BOARD, other], state, out, client([posting(1, "A", 3)]), NOW)
    assert run([BOARD, other], state, out, client(None), NOW)["failed"] == []

    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404 if "other" in str(request.url) else 200, json={"jobs": []})

    index = run([BOARD, other], state, out, httpx.Client(transport=httpx.MockTransport(handle)), NOW)
    assert index["failed"] == ["greenhouse:other"]
    assert [j["company"] for j in shard(out, "h24")] == ["Other"]
    with pytest.raises(RuntimeError):
        run([BOARD], state, out, client([], status=404), NOW)


def test_undated_jobs_on_the_first_crawl_are_not_called_new(tmp_path):
    undated = {**posting(1, "A", 0), "first_published": None}
    index = run([BOARD], tmp_path / "s", tmp_path / "o", client([undated]), NOW)
    assert sum(index["shards"].values()) == 0


@pytest.mark.parametrize(
    ("source", "reply"),
    [
        ("lever", [{"id": "a", "text": "T", "hostedUrl": "u", "createdAt": 1767960000000, "categories": {"location": "Remote"}}]),
        ("ashby", {"jobs": [{"id": "a", "title": "T", "jobUrl": "u", "location": "NYC", "publishedAt": "2026-01-09T12:00:00.000+00:00"}]}),
        ("smartrecruiters", {"content": [{"id": "a", "name": "T", "releasedDate": "2026-01-09T12:00:00Z", "location": {"city": "Reno", "country": "us"}}]}),
        ("workable", {"jobs": [{"shortcode": "a", "title": "T", "url": "u", "published_on": "2026-01-09", "country": "United States"}]}),
        ("recruitee", {"offers": [{"id": 1, "title": "T", "careers_url": "u", "published_at": "2026-01-09 12:00:00 UTC", "remote": True}]}),
    ],
)  # fmt: skip
def test_each_connector_reads_a_reply(source, reply):
    [p] = CONNECTORS[source][1](reply, "acme")
    assert p.title == "T" and p.url and p.posted_at.startswith("2026-01-09")


def test_a_skill_in_most_of_a_companys_postings_is_boilerplate(tmp_path):
    jobs = [{**posting(i, f"Role {i}", 3), "content": "We love robotics."} for i in range(20)]
    jobs[0]["title"] = "Robotics Engineer"
    jobs[1]["content"] += " SQL"
    run([BOARD], tmp_path / "s", tmp_path / "o", client(jobs), NOW)
    found = {j["title"]: j["skills"] for j in shard(tmp_path / "o", "h24")}
    assert (found["Robotics Engineer"], found["Role 1"], found["Role 2"]) == (["robotics"], ["SQL"], [])


def test_rules():
    assert [enrich.seniority(t) for t in ("ML Intern", "Software Engineer, New Grad", "Staff Engineer", "Engineer I")] == [
        "intern", "new-grad", "staff", "junior"]  # fmt: skip
    assert enrich.salary("range $120K–$150K plus equity") == (120000, 150000)
    assert enrich.salary("we raised $200 - $300 million") == (0, 0)
    assert enrich.skills("Go, Rust and C++ on AWS; let's go") == ["C++", "Go", "Rust", "AWS"]
    assert enrich.in_scope("Remote", True) and enrich.in_scope("Palo Alto, CA", False)
    assert not enrich.in_scope("Remote - India", True) and not enrich.in_scope("Toronto, Canada", False)
    assert iso("nonsense") == ""


def test_vectors_follow_the_shard_order_and_a_failure_keeps_the_feed(tmp_path):
    state = {"boards": {"b": {"baseline": "2026-01-01T00:00:00Z", "jobs": {}}}}
    for n, hour in enumerate(("10", "11")):
        state["boards"]["b"]["jobs"][str(n)] = {
            "id": str(n),
            "company": "Acme",
            "title": f"Engineer {n}",
            "location": "Remote",
            "skills": [],
            "postedAt": f"2026-12-04T{hour}:00:00Z",
            "firstSeen": "2026-12-04T11:00:00Z",
        }
    now = datetime(2026, 12, 4, 12, 30, tzinfo=UTC)

    index = write_shards(state, {}, tmp_path, now, lambda jobs: "".join(j["id"] for j in jobs).encode())
    assert index["vectors"] is True
    assert (tmp_path / "h24.vec").read_bytes() == b"10"

    def broken(jobs):
        raise OSError("no model")

    index = write_shards(state, {}, tmp_path, now, broken)
    assert index["vectors"] is False and index["shards"]["h24"] == 2


def test_a_company_introduction_does_not_count_as_the_role():
    intro = "We are the leading maker of computer vision systems in Python."
    texts = [f"{intro} This role sells to region {n}." for n in range(10)]
    common = repeated(texts)
    assert common == {intro} and repeated(texts[:3]) == frozenset()
    job = to_job(
        BOARD,
        Posting("1", "Sales Engineer", "u", "Austin, TX", False, "", f"{intro} You write SQL.", (0, 0)),
        "now",
        common,
    )
    assert job["skills"] == ["SQL"] and job["snippet"] == "You write SQL."


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Applicants must be a U.S. citizen.", "restricted"),
        ("Ability to obtain and maintain a U.S. Secret security clearance.", "restricted"),
        ("We are unable to sponsor visas for this role.", "no"),
        ("You can work in the US without the need for current or future sponsorship.", "no"),
        ("We do sponsor visas! We can't sponsor every role.", "offered"),
        ("Visa sponsorship is available.", "offered"),
        ("Our team sponsors a robotics club. We cannot wait to meet you.", ""),
    ],
)
def test_work_permission_comes_from_clear_wording_only(text, expected):
    assert enrich.visa(text) == expected


def test_near_duplicates_are_shown_once():
    from feed.pipeline import near_duplicate

    base = {
        "company": "Acme",
        "title": "Senior Data Engineer",
        "location": "Austin, TX",
        "remote": False,
        "snippet": "Build and run the pipelines that feed our analytics platform every day with Spark and Airflow.",
    }
    twin = base | {"title": "Senior Data Engineer (Austin)", "location": "Austin, Texas"}
    other_city = base | {"location": "Boston, MA"}
    other_role = base | {"snippet": "Lead the sales team and own the revenue plan for the whole region this year."}
    assert near_duplicate(base, twin)
    assert not near_duplicate(base, other_city)
    assert not near_duplicate(base, other_role)


def test_hn_hiring_reads_company_role_and_place():
    from feed.connectors import hn_hiring

    thread = {
        "children": [
            {"id": 1, "created_at": "2026-12-01T10:00:00.000Z",
             "text": "Acme | ONSITE | Austin, TX | Staff Engineer<p>We use Python."},
            {"id": 2, "created_at": "2026-12-01T10:00:00.000Z", "text": "just a chatty comment"},
        ]
    }  # fmt: skip
    (job,) = hn_hiring(thread, "x")
    assert (job.company, job.title, job.location) == ("Acme", "Staff Engineer", "Austin, TX")
    assert job.url.endswith("item?id=1")


def test_employer_key_and_h1b_lookup():
    assert enrich.employer_key("Stripe, Inc.") == enrich.employer_key("STRIPE") == "stripe"
    assert enrich.employer_key("Johnson & Johnson Co.") == "johnson and johnson"
    assert json.loads(open("feed/h1b.json").read())["stripe"] > 0


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        ("Software Engineer, New Grad 2027", "software"),
        ("Machine Learning Engineer, Ads", "ai-data"),
        ("Data Analyst Intern", "ai-data"),
        ("Senior FPGA Design Engineer", "hardware"),
        ("Associate Product Manager", "product"),
        ("Quantitative Researcher", "quant"),
        ("Technical Recruiter, Machine Learning", ""),
        ("Barista", ""),
    ],
)
def test_family(title, expected):
    assert enrich.family(title) == expected


def test_found_boards_keep_only_tech_roles():
    found = Board("greenhouse", "acme", "Acme", tech_only=True)
    sales = Posting("1", "Account Executive", "u", "Austin, TX", False, "", "")
    code = Posting("2", "Backend Software Engineer", "u", "Austin, TX", False, "", "")
    assert to_job(found, sales, "x") is None
    assert to_job(found, code, "x")["family"] == "software"
    assert to_job(BOARD, sales, "x")["family"] == ""


def test_a_board_with_odd_data_fails_alone():
    from feed.pipeline import merge

    good = Board("greenhouse", "good", "Good")
    odd = Board("greenhouse", "odd", "Odd")
    fine = Posting("1", "Software Engineer", "u", None, False, None, None)  # nulls are read as empty text
    broken = Posting("2", "Software Engineer", "u", "Austin, TX", False, "", "", salary=None)
    state, _, report = merge({}, [good, odd], [("ok", [fine], ""), ("ok", [broken], "")], NOW)
    assert report[good.key]["status"] == "ok" and report[odd.key]["status"].startswith("unreadable")
    assert odd.key not in state["boards"]


def test_workday_reads_pages_and_skips_a_site_that_refuses():
    from feed import pipeline

    board = Board("workday", "acme|wd5|Careers", "Acme")
    page = {"total": 2, "jobPostings": [
        {"title": "Software Engineer, New Grad", "externalPath": "/job/Austin-TX/Software-Engineer_R123", "locationsText": "Austin, TX", "postedOn": "Posted 3 Days Ago"},
        {"title": "Data Analyst", "externalPath": "/job/Remote/Data-Analyst_R124", "locationsText": "Remote, USA", "postedOn": "Posted Today"},
    ]}  # fmt: skip
    ok = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=page)))
    status, postings, _ = pipeline.fetch(ok, board, "")
    assert status == "ok" and [p.key for p in postings] == ["R123", "R124"]
    assert postings[0].url == "https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Software-Engineer_R123"
    refused = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(429)))
    assert pipeline.fetch(refused, board, "")[0] == "rate limited"


def test_workday_dates_and_partial_lists_keep_older_roles():
    from feed.connectors import workday_posted
    from feed.pipeline import merge

    assert workday_posted("Posted Today", NOW) == "2026-01-10T00:00:00Z"
    assert workday_posted("Posted 30+ Days Ago", NOW) == "2025-12-10T00:00:00Z"
    board = Board("workday", "acme|wd5|Careers", "Acme")
    first = [Posting("1", "Software Engineer", "u", "Austin, TX", False, iso("2026-01-05T00:00:00Z"), "")]
    state, _, _ = merge({}, [board], [("ok", first, "")], NOW)
    newer = [Posting("2", "Data Engineer", "u", "Austin, TX", False, iso("2026-01-10T00:00:00Z"), "")]
    state, events, _ = merge(state, [board], [("partial", newer, "")], NOW)
    assert sorted(state["boards"][board.key]["jobs"]) == ["workday:acme|wd5|Careers:1", "workday:acme|wd5|Careers:2"]
    assert not [e for e in events if e["event"] == "closed"]


def test_workday_sites_are_read_oldest_first_and_stop_after_three_refusals(monkeypatch):
    from feed import pipeline

    monkeypatch.setattr(pipeline, "WORKDAY_PAUSE", 0)
    sites = [Board("workday", f"t{i}|wd1|s", f"T{i}") for i in range(6)]
    state = {"boards": {s.key: {"checked": f"2026-01-0{i + 1}T00:00:00Z"} for i, s in enumerate(sites)}}
    asked = []

    def handle(request):
        asked.append(request.url.host.split(".")[0])
        return httpx.Response(200 if len(asked) == 2 else 429, json={"total": 0, "jobPostings": []})

    found = pipeline.fetch_workdays(httpx.Client(transport=httpx.MockTransport(handle)), sites, state)
    assert asked == ["t0", "t1", "t2", "t3", "t4"]  # checked longest ago first; one refusal is skipped, three stop
    statuses = [found[s.key][0] for s in sites]
    assert statuses == ["rate limited", "ok", "rate limited", "rate limited", "rate limited", "resting"]

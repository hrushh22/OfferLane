# OfferLane

A free, open-source job-hunt portal: a fresh job feed matched to each of your resumes, tailoring, autofill and
interview practice.

**Status:** early. You can add resumes (PDF or Word), keep each as a lane, import facts from GitHub, ORCID, BibTeX or a
LinkedIn export, search them with their sources, and make an encrypted backup, all in the browser.
A job feed from public company job boards, refreshed on a schedule that GitHub often delays by hours, shows what was
posted in the last hour to the last week. Jobs are ranked for each lane by shared skills, title, keywords and, if you
switch it on, meaning (a small model running in your browser), with the points for each shown. Ads whose wording rules out visa sponsorship, or asks for citizenship or a clearance, are
flagged and can be hidden. Paste a job ad to get a one-page resume made from your own lines: reordered and trimmed (no
model writes anything yet), with edits your resume doesn't back up flagged, the PDF read back to check it, and Word, text
and LaTeX copies. AI rewriting, autofill and interview practice are not built yet. [Try it](https://hrushh22.github.io/OfferLane/).

## Layout
| Path | What |
|---|---|
| `apps/web` | React, TypeScript and Tailwind web app (GitHub Pages) |
| `services/api` | FastAPI service (Docker) |
| `crawler` | Builds the job feed from public job-board APIs; [companies.json](crawler/companies.json) lists the boards |
| `packages/schema` | JSON Schema, the source for the Zod types and Pydantic models |
| `docs` | Decision records and deployment notes |

## Run it
Needs Node 24 and [uv](https://docs.astral.sh/uv/).

```bash
npm ci
uv sync --project services/api
npm run dev                                                          # web on :5173
uv run --directory services/api uvicorn app.main:app --reload        # API on :8000
```

Set `VITE_API_BASE=http://localhost:8000` to connect them, or run the API with `docker compose up`.

## Check it
To build a local feed: `uv run --directory crawler python -m feed --state ../.feed --out ../apps/web/public/data`.

`bash scripts/check.sh` generates the shared types, then lints, typechecks, tests, builds and checks licences.

## Quality
Resume parsing has a gate in CI; [docs/EVAL.md](docs/EVAL.md) says what it does and does not show.
The matcher's [bias audit](docs/BIAS.md) found small but non-zero score changes from personal details. Ranking quality
is not measured yet: the app collects your answers and compares the scoring methods on them.

## Licence
[MIT](LICENSE). Third-party items are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

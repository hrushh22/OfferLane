# OfferLane

A free, open-source job-hunt portal: a fresh job feed matched to each of your resumes, tailoring, autofill and
interview practice.

**Status:** early. The foundations are in place; the features are being built.

## Layout
| Path | What |
|---|---|
| `apps/web` | React, TypeScript and Tailwind web app (GitHub Pages) |
| `services/api` | FastAPI service (Docker) |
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
`bash scripts/check.sh` generates the shared types, then lints, typechecks, tests, builds and checks licences.

## Licence
[MIT](LICENSE). Third-party items are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

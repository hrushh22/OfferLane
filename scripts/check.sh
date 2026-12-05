#!/usr/bin/env bash
# Runs everything CI runs, except the Docker build.
set -euo pipefail
cd "$(dirname "$0")/.."
api=services/api

npm run generate
npm run lint
npm run typecheck
npm test
npm run eval:parsing -w @offerlane/web
npm run build
python3 scripts/check_licences.py npm
uv run --project "$api" ruff check --config "$api/pyproject.toml" "$api" scripts
uv run --project "$api" ruff format --check --config "$api/pyproject.toml" "$api" scripts
uv run --directory "$api" pytest -q
uv run --project "$api" python scripts/check_licences.py python
uv run --project crawler ruff check --config crawler/pyproject.toml crawler
uv run --project crawler ruff format --check --config crawler/pyproject.toml crawler
uv run --directory crawler pytest -q
uv run --project crawler python scripts/check_licences.py python

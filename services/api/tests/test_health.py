import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app

SCHEMA = Path(__file__).parents[3] / "packages" / "schema" / "schemas" / "health.json"


def client(env: dict[str, str]) -> TestClient:
    return TestClient(create_app(load_settings(env)))


def test_health_matches_the_shared_schema():
    body = client({"GIT_COMMIT": "abc1234"}).get("/api/health").json()
    assert set(body) == set(json.loads(SCHEMA.read_text())["required"])
    assert body["status"] == "ok"
    assert body["commit"] == "abc1234"


def test_only_listed_origins_get_cors_headers():
    api = client({"ALLOWED_ORIGINS": "https://example.test/"})
    allowed = api.get("/api/health", headers={"Origin": "https://example.test"})
    other = api.get("/api/health", headers={"Origin": "https://evil.test"})
    assert allowed.headers["access-control-allow-origin"] == "https://example.test"
    assert "access-control-allow-origin" not in other.headers

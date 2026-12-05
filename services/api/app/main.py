import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings, load_settings
from app.models.health import Health

VERSION = "0.1.0"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    started = time.monotonic()
    app = FastAPI(title="OfferLane API", version=VERSION)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/api/health")
    def health() -> Health:
        return Health(
            status="ok",
            service="offerlane-api",
            version=VERSION,
            commit=settings.commit,
            uptime_seconds=round(time.monotonic() - started, 1),
        )

    return app


app = create_app()

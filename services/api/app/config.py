import os
from dataclasses import dataclass

DEFAULT_ORIGINS = "https://hrushh22.github.io,http://localhost:5173"


@dataclass(frozen=True)
class Settings:
    allowed_origins: tuple[str, ...]
    commit: str


def load_settings(env: dict[str, str] | None = None) -> Settings:
    env = dict(os.environ) if env is None else env
    origins = env.get("ALLOWED_ORIGINS") or DEFAULT_ORIGINS
    return Settings(
        allowed_origins=tuple(o.strip().rstrip("/") for o in origins.split(",") if o.strip()),
        commit=env.get("RENDER_GIT_COMMIT") or env.get("GIT_COMMIT") or "unknown",
    )

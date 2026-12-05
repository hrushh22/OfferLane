# Generated from packages/schema/schemas. Do not edit; run `npm run generate`.

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, confloat


class Status(StrEnum):
    ok = "ok"


class Health(BaseModel):
    """
    Response of GET /api/health.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    status: Status
    service: str
    version: str
    commit: str
    uptime_seconds: confloat(ge=0.0)

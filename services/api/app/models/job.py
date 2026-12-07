# Generated from packages/schema/schemas. Do not edit; run `npm run generate`.

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field, conint


class Seniority(StrEnum):
    intern = "intern"
    new_grad = "new-grad"
    junior = "junior"
    mid = "mid"
    senior = "senior"
    staff = "staff"
    manager = "manager"


class Family(StrEnum):
    """
    Kind of tech role, read from the title; empty for other roles.
    """

    field_ = ""
    software = "software"
    ai_data = "ai-data"
    hardware = "hardware"
    product = "product"
    quant = "quant"


class Visa(StrEnum):
    """
    What the ad's wording says about work permission; empty if nothing was recognised.
    """

    field_ = ""
    restricted = "restricted"
    no = "no"
    offered = "offered"


class Job(BaseModel):
    """
    One open job in a feed shard.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: str
    source: str
    company: str
    title: str
    url: str
    location: str
    remote: bool
    seniority: Seniority
    family: Family | None = Field(
        None,
        description="Kind of tech role, read from the title; empty for other roles.",
    )
    salaryMin: conint(ge=0) = Field(..., description="US dollars a year; 0 if not stated.")
    salaryMax: conint(ge=0)
    skills: list[str]
    visa: Visa | None = Field(
        None,
        description="What the ad's wording says about work permission; empty if nothing was recognised.",
    )
    h1b: conint(ge=1) | None = Field(
        None,
        description="Certified H-1B filings by the employer in FY2026 (US Dept of Labor); absent if under 10.",
    )
    snippet: str
    postedAt: str = Field(..., description="ISO time the board reports; empty if it reports none.")
    firstSeen: str = Field(..., description="ISO time this crawler first saw the job.")

# Generated from packages/schema/schemas. Do not edit; run `npm run generate`.

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field, conint


class Kind(StrEnum):
    summary = "summary"
    experience = "experience"
    project = "project"
    education = "education"
    publication = "publication"
    skill = "skill"
    award = "award"
    other = "other"


class Source(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    document: str
    line: conint(ge=0)


class VaultItem(BaseModel):
    """
    One fact in the career vault, with where it came from.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: str
    kind: Kind
    title: str
    organisation: str
    start: str = Field(..., description="YYYY or YYYY-MM, empty if unknown.")
    end: str = Field(..., description="YYYY, YYYY-MM or present, empty if unknown.")
    text: str
    sources: list[Source]
    needsReview: bool

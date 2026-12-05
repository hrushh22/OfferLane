# Generated from packages/schema/schemas. Do not edit; run `npm run generate`.

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, constr


class Filters(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    locations: list[str]
    remote: bool
    needsSponsorship: bool
    newGrad: bool


class Lane(BaseModel):
    """
    One resume and the way it is used to search and tailor.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: str
    name: constr(min_length=1)
    baseDocument: str
    targetTitles: list[str]
    itemIds: list[str]
    rules: list[str]
    filters: Filters

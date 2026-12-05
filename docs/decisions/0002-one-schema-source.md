# 0002. JSON Schema is the single source for shared types

- **Status:** accepted
- **Date:** 2026-12-04

## Context
The web app (TypeScript) and the API (Python) exchange the same shapes.

## Options
- Write Zod and Pydantic models by hand: they drift.
- Generate TypeScript from the API's OpenAPI output: ties the browser's own data shapes to the server.
- Keep JSON Schema files and generate both sides.

## Decision
JSON Schema files in `packages/schema/schemas`, with generated code committed and CI failing if it is stale.

## Consequences
One place to change a shape. Anyone changing a schema runs `npm run generate`.

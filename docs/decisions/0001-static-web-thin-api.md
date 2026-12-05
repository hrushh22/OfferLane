# 0001. Static web app with a thin, stateless API

- **Status:** accepted
- **Date:** 2026-12-04

## Context
The project has to run at no cost, stay reachable at any hour, and keep resumes private.

## Options
- A server-rendered app with a database: simple to write, but the server holds personal data, and free servers sleep.
- A static app that does private work in the browser, with a small API only for what needs a secret or an agent.

## Decision
The second. The web app is static (GitHub Pages) and keeps user data in the browser. The API (FastAPI) holds no user
data.

## Consequences
The site works while the API sleeps. Heavy work has to fit in a browser, and data does not sync between devices
without an export.

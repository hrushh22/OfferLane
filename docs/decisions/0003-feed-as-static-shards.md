# 0003. The job feed is static files, with state kept in a GitHub release

- **Status:** accepted
- **Date:** 2026-12-04

## Context
The feed needs to refresh hourly at no cost, with no server or database to keep running.

## Options
- A database behind the API: free tiers sleep or expire, and every visit would load the server.
- Committing data to git: the history would grow without bound.
- Building gzipped shards in GitHub Actions, publishing them with the site, and keeping the crawler's state and the
  history log as release assets.

## Decision
The third. Shards are split by age so the browser downloads only the window it shows.

## Consequences
Freshness depends on scheduled runs, which GitHub may delay and pauses after 60 quiet days. A job is marked closed on
the first successful crawl of its board that no longer lists it; a board that fails keeps its previous jobs.

# OfferLane tool server

Lets any MCP client search the public OfferLane job feed. One file, no dependencies, no API key; needs Node 22 or newer.

Tools: `search_jobs(query, level, remote, days)` (25 newest matches), `get_job(id)`, `market_summary()`.

## Add it to a client

Most clients take a server entry like this (use the full path on your machine):

```json
{
  "mcpServers": {
    "offerlane": {
      "command": "node",
      "args": ["/path/to/OfferLane/apps/mcp/server.mjs"]
    }
  }
}
```

It talks over stdio and only reads `https://hrushh22.github.io/OfferLane/data/`. Nothing you type is sent to the feed.

## Test

From the repository root: `node --test apps/mcp`

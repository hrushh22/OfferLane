import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { createServer } from "./server.mjs";

const now = Date.parse("2026-01-10T12:00:00Z");
const job = (id, extra = {}) => ({
  id, company: "Acme", title: "Data Engineer", url: "https://example.test", location: "Austin, TX", remote: false,
  seniority: "mid", salaryMin: 0, salaryMax: 0, skills: ["SQL"], snippet: "", postedAt: new Date(now - 3_600_000).toISOString(),
  firstSeen: "2026-01-01T00:00:00Z", ...extra,
});
const shards = {
  h1: [job("a")],
  h24: [job("b", { title: "ML Intern", seniority: "intern", remote: true, salaryMin: 100, salaryMax: 200 })],
  d30: [job("c", { postedAt: "2025-12-20T00:00:00Z" })],
};
const fetcher = async (url) => new Response(gzipSync(JSON.stringify(shards[url.split("/").pop().split(".")[0]] ?? [])));
const server = createServer({ fetcher, now: () => now });
const send = (method, params, id = 1) => server(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
const tool = async (name, args) => {
  const { result } = await send("tools/call", { name, arguments: args });
  return result.isError ? result : JSON.parse(result.content[0].text);
};

test("handshake, tool list and protocol errors", async () => {
  assert.equal((await send("initialize", { protocolVersion: "2024-11-05" })).result.protocolVersion, "2024-11-05");
  assert.equal(await server('{"jsonrpc":"2.0","method":"notifications/initialized"}'), undefined);
  assert.deepEqual((await send("tools/list")).result.tools.map((t) => t.name), ["search_jobs", "get_job", "market_summary"]);
  assert.equal((await server("{")).error.code, -32700);
  assert.equal((await send("nope")).error.code, -32601);
  assert.equal((await send("tools/call", { name: "toString" })).error.code, -32602);
});

test("search_jobs, get_job and market_summary", async () => {
  assert.deepEqual((await tool("search_jobs", {})).jobs.map((j) => j.id), ["a", "b"]);
  assert.deepEqual((await tool("search_jobs", { query: "ml", level: "intern", remote: true })).jobs.map((j) => j.id), ["b"]);
  assert.equal((await tool("search_jobs", { days: 30 })).total, 3);
  assert.equal((await tool("get_job", { id: "c" })).id, "c");
  assert.equal((await tool("get_job", { id: "zzz" })).isError, true);
  const summary = await tool("market_summary");
  assert.deepEqual([summary.total, summary.newInLast24Hours, summary.salary.statedBy], [3, 2, 1]);
});

test("reports a feed that can't be read", async () => {
  const down = createServer({ fetcher: async () => new Response("", { status: 503 }) });
  const reply = await down('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"market_summary"}}');
  assert.equal(reply.result.isError, true);
});

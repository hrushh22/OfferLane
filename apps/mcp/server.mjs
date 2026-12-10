#!/usr/bin/env node
// Tool server for the public OfferLane job feed. Speaks MCP: JSON-RPC 2.0, one message per line on stdio.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const BASE = "https://hrushh22.github.io/OfferLane/data/";
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const KEEP = 10 * 60_000;
const LEVELS = ["intern", "new-grad", "junior", "mid", "senior", "staff", "manager"];

export const tools = [
  {
    name: "search_jobs",
    description: "Search open jobs, newest first. Every word of the query must appear in the title, company, location or skills.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search words; leave out for all jobs." },
        level: { type: "string", enum: LEVELS },
        remote: { type: "boolean", description: "true for remote jobs only." },
        days: { type: "number", minimum: 1, description: "Posted within this many days (default 7)." },
      },
    },
  },
  {
    name: "get_job",
    description: "One job by its id, as returned by search_jobs.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "market_summary",
    description: "Counts over jobs posted in the last 30 days: levels, kinds of role, skills, companies, salary and visa wording.",
    inputSchema: { type: "object", properties: {} },
  },
];

const posted = (job) => Date.parse(job.postedAt || job.firstSeen);

function shardsFor(days) {
  const names = ["h1", "h24"];
  if (days > 1) names.push("h48");
  if (days > 2) names.push("d7");
  if (days > 7) names.push("d30");
  if (days > 30) names.push("early");
  return names;
}

function top(values, limit) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]).slice(0, limit));
}

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;

export function createServer({ fetcher = fetch, base = BASE, now = Date.now } = {}) {
  const cache = new Map();

  async function shard(name) {
    const kept = cache.get(name);
    if (kept && now() - kept.at < KEEP) return kept.jobs;
    const res = await fetcher(`${base}${name}.json.gz`);
    if (!res.ok) throw new Error(`The job feed isn't available right now (${res.status}).`);
    let bytes = Buffer.from(await res.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
    const jobs = JSON.parse(bytes.toString("utf8"));
    cache.set(name, { at: now(), jobs });
    return jobs;
  }

  async function load(days) {
    const jobs = (await Promise.all(shardsFor(days).map(shard))).flat();
    return [...new Map(jobs.map((j) => [j.id, j])).values()];
  }

  const call = {
    async search_jobs({ query = "", level, remote, days = 7 }) {
      if (typeof query !== "string") throw new Error("query must be text.");
      if (level && !LEVELS.includes(level)) throw new Error(`level must be one of: ${LEVELS.join(", ")}.`);
      if (!(days > 0)) throw new Error("days must be a positive number.");
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const found = (await load(days))
        .filter((j) => {
          if (now() - posted(j) > days * 86_400_000) return false;
          if (level && j.seniority !== level) return false;
          if (remote && !j.remote) return false;
          const text = `${j.title} ${j.company} ${j.location} ${j.skills.join(" ")}`.toLowerCase();
          return words.every((w) => text.includes(w));
        })
        .sort((a, b) => posted(b) - posted(a));
      return {
        total: found.length,
        jobs: found.slice(0, 25).map(({ id, title, company, location, remote, seniority, salaryMin, salaryMax, url, postedAt }) => ({
          id, title, company, location, remote, seniority, salaryMin, salaryMax, url, postedAt,
        })),
      };
    },
    async get_job({ id }) {
      if (!id) throw new Error("id is required.");
      const job = (await load(Infinity)).find((j) => j.id === id);
      if (!job) throw new Error("No open job has that id.");
      return job;
    },
    async market_summary() {
      const jobs = await load(30);
      const paid = jobs.filter((j) => j.salaryMax > 0);
      return {
        window: "last 30 days",
        total: jobs.length,
        newInLast24Hours: jobs.filter((j) => now() - posted(j) <= 86_400_000).length,
        remote: jobs.filter((j) => j.remote).length,
        levels: top(jobs.map((j) => j.seniority), LEVELS.length),
        kinds: top(jobs.map((j) => j.family || "other"), 10),
        topSkills: top(jobs.flatMap((j) => j.skills), 15),
        topCompanies: top(jobs.map((j) => j.company), 10),
        salary: { statedBy: paid.length, medianMin: median(paid.map((j) => j.salaryMin || j.salaryMax)), medianMax: median(paid.map((j) => j.salaryMax)) },
        visaWording: top(jobs.map((j) => j.visa || "not recognised"), 4),
        employerFilesH1B: jobs.filter((j) => j.h1b).length,
      };
    },
  };

  /** Answers one line of input. Returns undefined when no reply is due. */
  return async function handle(line) {
    const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return fail(null, -32700, "Parse error");
    }
    const { id, method, params = {} } = message ?? {};
    if (typeof method !== "string") return fail(id ?? null, -32600, "Invalid request");
    if (id === undefined) return undefined; // a notification
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    if (method === "initialize") {
      const version = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0];
      return ok({ protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: "offerlane-jobs", version: "0.1.0" } });
    }
    if (method === "ping") return ok({});
    if (method === "tools/list") return ok({ tools });
    if (method === "tools/call") {
      if (!Object.hasOwn(call, params.name)) return fail(id, -32602, `Unknown tool: ${params.name}`);
      try {
        const result = await call[params.name](params.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(result) }] });
      } catch (error) {
        return ok({ content: [{ type: "text", text: error.message }], isError: true });
      }
    }
    return fail(id, -32601, "Method not found");
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const handle = createServer();
  createInterface({ input: process.stdin }).on("line", async (line) => {
    if (!line.trim()) return;
    const reply = await handle(line);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
}

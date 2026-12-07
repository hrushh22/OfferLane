// @vitest-environment node
import { gzipSync } from "node:zlib";
import type { Job, Lane, VaultItem } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import { ago, filter, loadFeed, loadVectors, rank, windows } from "./feed";

const now = Date.parse("2026-01-10T12:00:00Z");
const job = (id: string, title: string, hours: number, skills: string[], extra: Partial<Job> = {}): Job => ({
  id, source: "greenhouse", company: "Acme", title, url: "https://example.test", location: "Austin, TX", remote: false,
  seniority: "mid", salaryMin: 0, salaryMax: 0, skills, snippet: "", postedAt: new Date(now - hours * 3_600_000).toISOString(),
  firstSeen: "2026-01-01T00:00:00Z", ...extra,
});
const jobs = [job("1", "Sales Lead", 0.5, []), job("2", "Data Engineer", 5, ["SQL", "Spark", "computer vision"]), job("3", "Data Engineer Intern", 30, ["SQL"], { remote: true, seniority: "intern" })];

describe("feed", () => {
  it("filters by age, remote, career stage and search words", () => {
    const ids = (...args: Parameters<typeof filter> extends [unknown, infer W, infer F, unknown] ? [W, F] : never) => filter(jobs, args[0], args[1], now).map((j) => j.id);
    const none = { query: "", remoteOnly: false, earlyCareer: false };
    expect(ids(windows[0], none)).toEqual(["1"]);
    expect(ids(windows[1], none)).toEqual(["1", "2"]);
    expect(ids(windows[3], { ...none, remoteOnly: true, earlyCareer: true })).toEqual(["3"]);
    expect(ids(windows[3], { ...none, query: "data spark" })).toEqual(["2"]);
    const ruled = [{ ...jobs[0], visa: "no" as const }, { ...jobs[1], visa: "offered" as const }];
    expect(filter(ruled, windows[3], { ...none, needsSponsorship: true }, now).map((j) => j.id)).toEqual(["2"]);
  });
  it("filters by any of the chosen levels, matching title words as well as seniority", () => {
    const set = [
      job("a", "Software Engineering Intern, Summer 2027", 1, [], { seniority: "intern" }),
      job("b", "Co-op, Data", 1, [], { seniority: "intern" }),
      job("c", "Software Engineer, New Grad 2027", 1, [], { seniority: "new-grad" }),
      job("d", "Senior Staff Engineer", 1, [], { seniority: "staff" }),
      job("e", "Engineering Manager", 1, [], { seniority: "manager" }),
    ];
    const ids = (levels: string[]) => filter(set, windows[1], { query: "", remoteOnly: false, levels }, now).map((j) => j.id);
    expect(ids([])).toEqual(["a", "b", "c", "d", "e"]);
    expect(ids(["summer"])).toEqual(["a"]);
    expect(ids(["coop", "newgrad"])).toEqual(["b", "c"]); // a summer internship is not a new-grad role
    expect(ids(["seniorstaff", "manager"])).toEqual(["d", "e"]);
  });
  it("ranks by the chosen lane, finds the best lane and points out a better one", () => {
    const facts = (id: string, title: string, text: string) => ({ lane: { id, name: id, targetTitles: [title] } as Lane, items: [{ kind: "project", text, title: "" } as VaultItem] });
    const lanes = [facts("data", "Data Engineer", "SQL, Spark and computer vision pipelines"), facts("sales", "Sales Lead", "Closed deals")];
    expect(rank(jobs, lanes, "").map((r) => [r.job.id, r.fit])).toEqual([["1", undefined], ["2", undefined], ["3", undefined]]);
    expect(rank(jobs, lanes, "data")[0]).toMatchObject({ job: { id: "2" }, fit: { missing: [] } });
    expect(rank(jobs, lanes, "data")[0].fit!.score).toBeGreaterThan(90);
    expect(rank(jobs, lanes, "data").find((r) => r.job.id === "1")?.better?.lane.id).toBe("sales");
    expect(rank(jobs, lanes, "all").map((r) => [r.job.id, r.fit?.lane.id])).toEqual([["2", "data"], ["3", "data"], ["1", "sales"]]);
    expect(rank(jobs, lanes, "sales").find((r) => r.job.id === "2")?.fit?.missing).toEqual(["SQL", "Spark", "computer vision"]);
  });
  it("loads packed and unpacked shards", async () => {
    const fetcher: typeof fetch = async (url) => {
      const name = String(url);
      if (name.endsWith("index.json")) return new Response(JSON.stringify({ generatedAt: "2026-01-10T12:00:00Z", open: 1, checked: {} }));
      return new Response(name.endsWith("h1.json.gz") ? gzipSync(JSON.stringify([jobs[0]])) : JSON.stringify([jobs[1]]));
    };
    expect((await loadFeed("/", windows[1], fetcher)).jobs.map((j) => j.id)).toEqual(["1", "2"]);
  });
  it("lines job vectors up with their shard and skips a file that doesn't fit", async () => {
    const fetcher: typeof fetch = async (url) => new Response(new Uint8Array(String(url).endsWith("h1.vec") ? 384 : 5));
    expect([...(await loadVectors("/", windows[1], [[jobs[0]], [jobs[1]]], fetcher)).keys()]).toEqual(["1"]);
  });
  it("words ages", () => {
    expect([ago(now - 120_000, now), ago(now - 7_200_000, now), ago(now - 5 * 86_400_000, now)]).toEqual(["2 min ago", "2 h ago", "5 days ago"]);
  });
});

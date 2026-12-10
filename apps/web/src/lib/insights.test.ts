import type { Job } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import { percent, summarize } from "./insights";

const now = Date.parse("2026-01-10T12:00:00Z");
const job = (id: string, extra: Partial<Job> = {}): Job => ({
  id, source: "greenhouse", company: "Acme", title: "Engineer", url: "https://example.test", location: "Austin, TX", remote: false,
  seniority: "mid", salaryMin: 0, salaryMax: 0, skills: [], snippet: "", postedAt: new Date(now - 3_600_000).toISOString(),
  firstSeen: "2026-01-01T00:00:00Z", ...extra,
});

describe("insights", () => {
  const jobs = [
    job("1", { family: "software", salaryMin: 100000, salaryMax: 150000, skills: ["SQL", "Go"], visa: "offered", h1b: 20 }),
    job("2", { family: "software", salaryMin: 120000, salaryMax: 200000, skills: ["SQL"], seniority: "intern" }),
    job("3", { company: "Beta", postedAt: "2026-01-01T00:00:00Z", visa: "no" }),
  ];

  it("counts openings, skills, companies, salary and visa wording, once per job", () => {
    const s = summarize([...jobs, jobs[0]], now);
    expect([s.total, s.newToday, s.h1b]).toEqual([3, 2, 1]);
    expect(s.skills[0]).toEqual({ label: "SQL", count: 2 });
    expect(s.companies[0]).toEqual({ label: "Acme", count: 2 });
    expect(s.salary).toEqual({ count: 2, low: 110000, high: 175000 });
    expect(s.visa.map((v) => v.count)).toEqual([1, 1, 0, 1]);
    expect(s.levels.find((l) => l.label === "Internship")?.count).toBe(1);
  });

  it("filters by kind of role but still shows every kind", () => {
    const s = summarize(jobs, now, "other");
    expect(s.total).toBe(1);
    expect(s.salary).toBeUndefined();
    expect(s.kinds.find((k) => k.label === "Software")?.count).toBe(2);
    expect(percent(1, 0)).toBe(0);
  });
});

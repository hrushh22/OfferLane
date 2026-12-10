import type { Job } from "@offerlane/schema";
import { FAMILIES, postedTime } from "./feed";

export interface Bar {
  label: string;
  count: number;
}

const SENIORITY: [Job["seniority"], string][] = [
  ["intern", "Internship"],
  ["new-grad", "New grad"],
  ["junior", "Junior"],
  ["mid", "Mid"],
  ["senior", "Senior"],
  ["staff", "Staff"],
  ["manager", "Manager / director"],
];

/** "other" stands for roles the crawler gave no family. */
export const KINDS = [...FAMILIES, { id: "other", label: "Other roles" }] as const;
const kindOf = (job: Job) => job.family || "other";

function top(values: string[], limit: number): Bar[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2 || 0);
}

/** The market view of a set of jobs. `kind` narrows everything except the chart of kinds. */
export function summarize(all: Job[], now: number, kind = "") {
  const unique = [...new Map(all.map((j) => [j.id, j])).values()];
  const jobs = kind ? unique.filter((j) => kindOf(j) === kind) : unique;
  const paid = jobs.filter((j) => j.salaryMax > 0);
  return {
    total: jobs.length,
    newToday: jobs.filter((j) => now - postedTime(j) <= 24 * 3_600_000).length,
    kinds: KINDS.map((k) => ({ label: k.label, count: unique.filter((j) => kindOf(j) === k.id).length })),
    levels: SENIORITY.map(([id, label]) => ({ label, count: jobs.filter((j) => j.seniority === id).length })),
    skills: top(jobs.flatMap((j) => [...new Set(j.skills)]), 12),
    companies: top(jobs.map((j) => j.company), 10),
    salary: paid.length
      ? { count: paid.length, low: median(paid.map((j) => j.salaryMin || j.salaryMax)), high: median(paid.map((j) => j.salaryMax)) }
      : undefined,
    visa: [
      { label: "Sponsorship mentioned", count: jobs.filter((j) => j.visa === "offered").length },
      { label: "No sponsorship", count: jobs.filter((j) => j.visa === "no").length },
      { label: "Citizenship or clearance rule", count: jobs.filter((j) => j.visa === "restricted").length },
      { label: "Nothing recognised", count: jobs.filter((j) => !j.visa).length },
    ],
    h1b: jobs.filter((j) => j.h1b).length,
  };
}

export const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);

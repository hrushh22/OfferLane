import { jobSchema, type Job, type Lane, type VaultItem } from "@offerlane/schema";
import { z } from "zod";
import { tokens } from "./search/bm25";

export const windows = [
  { id: "1h", label: "1 hour", hours: 1, shards: ["h1"] },
  { id: "24h", label: "24 hours", hours: 24, shards: ["h1", "h24"] },
  { id: "48h", label: "48 hours", hours: 48, shards: ["h1", "h24", "h48"] },
  { id: "7d", label: "7 days", hours: 168, shards: ["h1", "h24", "h48", "d7"] },
] as const;
export type Window = (typeof windows)[number];

const indexSchema = z.object({ generatedAt: z.string(), open: z.number(), checked: z.record(z.string(), z.string()) });
export type FeedIndex = z.infer<typeof indexSchema>;

async function read(url: string, fetcher: typeof fetch): Promise<unknown> {
  const res = await fetcher(url, { cache: "no-cache" });
  if (!res.ok) throw new Error("The job feed isn't available right now.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers unpack .gz files on the way, so look at the bytes rather than the name.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}

export async function loadFeed(base: string, window: Window, fetcher: typeof fetch = fetch) {
  const index = indexSchema.parse(await read(`${base}data/index.json`, fetcher));
  const shards = await Promise.all(window.shards.map(async (s) => z.array(jobSchema).parse(await read(`${base}data/${s}.json.gz`, fetcher))));
  return { index, jobs: shards.flat() };
}

export const postedTime = (job: Job) => Date.parse(job.postedAt || job.firstSeen);

export function ago(time: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

export interface LaneFacts {
  lane: Lane;
  items: VaultItem[];
}

export interface Fit {
  lane: Lane;
  score: number;
  matched: string[];
  missing: string[];
}

export interface Ranked {
  job: Job;
  fit?: Fit; // the chosen lane, or the best one across all lanes
  better?: Fit; // another lane that fits clearly better than the chosen one
}

export const ALL_LANES = "all";
const CLEARLY = 15;

const prepare = ({ lane, items }: LaneFacts) => ({
  lane,
  text: ` ${items.map((i) => tokens(`${i.text} ${i.title}`).join(" ")).join(" ")} `,
  titles: new Set(tokens(lane.targetTitles.join(" ")).filter((t) => t.length > 1 && t !== "and")),
});

function fit(job: Job, facts: ReturnType<typeof prepare>): Fit {
  const has = (skill: string) => facts.text.includes(` ${tokens(skill).join(" ")} `);
  const matched = job.skills.filter(has);
  const shared = tokens(job.title).filter((t) => facts.titles.has(t)).length;
  const coverage = job.skills.length ? matched.length / Math.max(3, job.skills.length) : 0;
  return { lane: facts.lane, matched, missing: job.skills.filter((s) => !has(s)), score: Math.round(60 * coverage + 40 * Math.min(1, shared / 2)) };
}

/**
 * A first, simple match: shared skills and title words. It says what it counted, and nothing more.
 * Jobs that score the same stay in newest-first order.
 */
export function rank(jobs: Job[], lanes: LaneFacts[], chosen: string): Ranked[] {
  const prepared = chosen ? lanes.map(prepare) : [];
  return jobs
    .map((job): Ranked => {
      const fits = prepared.map((p) => fit(job, p));
      const best = fits.reduce<Fit | undefined>((top, f) => (!top || f.score > top.score ? f : top), undefined);
      if (chosen === ALL_LANES) return { job, fit: best };
      const own = fits.find((f) => f.lane.id === chosen);
      return { job, fit: own, better: own && best && best.score >= own.score + CLEARLY ? best : undefined };
    })
    .sort((a, b) => (b.fit?.score ?? 0) - (a.fit?.score ?? 0) || postedTime(b.job) - postedTime(a.job));
}

export interface Filters {
  query: string;
  remoteOnly: boolean;
  earlyCareer: boolean;
}

export function filter(jobs: Job[], window: Window, filters: Filters, now: number): Job[] {
  const words = tokens(filters.query);
  return jobs.filter((job) => {
    if (now - postedTime(job) > window.hours * 3_600_000) return false;
    if (filters.remoteOnly && !job.remote) return false;
    if (filters.earlyCareer && !["intern", "new-grad", "junior"].includes(job.seniority)) return false;
    const text = ` ${tokens(`${job.title} ${job.company} ${job.location} ${job.skills.join(" ")}`).join(" ")}`;
    return words.every((w) => text.includes(` ${w}`));
  });
}

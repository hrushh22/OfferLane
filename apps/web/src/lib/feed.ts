import { jobSchema, type Job, type Lane, type VaultItem } from "@offerlane/schema";
import { z } from "zod";
import { breakdown, cosine, meaningValue, total, type Part } from "./match/score";
import { bm25, tokens } from "./search/bm25";

export const windows = [
  { id: "1h", label: "1 hour", hours: 1, shards: ["h1"] },
  { id: "24h", label: "24 hours", hours: 24, shards: ["h1", "h24"] },
  { id: "48h", label: "48 hours", hours: 48, shards: ["h1", "h24", "h48"] },
  { id: "7d", label: "7 days", hours: 168, shards: ["h1", "h24", "h48", "d7"] },
  { id: "30d", label: "30 days", hours: 720, shards: ["h1", "h24", "h48", "d7", "d30"] },
  // Past 30 days the feed keeps only internships and new-grad roles that are still open.
  { id: "any", label: "Any time", hours: Infinity, shards: ["h1", "h24", "h48", "d7", "d30", "early"] },
] as const;
export type Window = (typeof windows)[number];

const indexSchema = z.object({ generatedAt: z.string(), open: z.number(), checked: z.record(z.string(), z.string()), vectors: z.boolean().optional() });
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
  return { index, shards, jobs: shards.flat() };
}

const DIMENSIONS = 384;

/** The crawler's job vectors, by job id. A shard whose file doesn't line up with its jobs is skipped. */
export async function loadVectors(base: string, window: Window, shards: Job[][], fetcher: typeof fetch = fetch) {
  const vectors = new Map<string, Int8Array>();
  await Promise.all(
    window.shards.map(async (name, s) => {
      const res = await fetcher(`${base}data/${name}.vec`, { cache: "no-cache" });
      if (!res.ok) return;
      const bytes = new Int8Array(await res.arrayBuffer());
      if (bytes.length !== shards[s].length * DIMENSIONS) return;
      shards[s].forEach((job, i) => vectors.set(job.id, bytes.subarray(i * DIMENSIONS, (i + 1) * DIMENSIONS)));
    }),
  );
  return vectors;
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
  parts: Part[];
  features: (number | null)[]; // what the score counted, kept with your answers for learning
  matched: string[];
  missing: string[];
}

export interface Ranked {
  job: Job;
  fit?: Fit; // the chosen lane, or the best one across all lanes
  better?: Fit; // another lane that fits clearly better than the chosen one
}

export interface Extras {
  jobVectors?: Map<string, Int8Array>;
  laneVectors?: Map<string, Float32Array>;
  weights?: Map<string, number[]>; // learned per lane
}

export const ALL_LANES = "all";
const CLEARLY = 15;

function prepare({ lane, items }: LaneFacts, docs: string[][]) {
  const wanted = [...lane.targetTitles ?? [], ...items.filter((i) => i.kind === "skill").map((i) => i.text)].join(" ");
  return {
    lane,
    text: ` ${items.map((i) => tokens(`${i.text} ${i.title}`).join(" ")).join(" ")} `,
    titles: new Set(tokens(lane.targetTitles.join(" ")).filter((t) => t.length > 1 && t !== "and")),
    keywords: bm25(docs, wanted),
  };
}

function fit(job: Job, index: number, facts: ReturnType<typeof prepare>, extras: Extras): Fit {
  const has = (skill: string) => facts.text.includes(` ${tokens(skill).join(" ")} `);
  const matched = job.skills.filter(has);
  const shared = tokens(job.title).filter((t) => facts.titles.has(t)).length;
  const jobVector = extras.jobVectors?.get(job.id);
  const laneVector = extras.laneVectors?.get(facts.lane.id);
  const features = [
    job.skills.length ? matched.length / Math.max(3, job.skills.length) : 0,
    Math.min(1, shared / 2),
    Math.min(1, facts.keywords.scores[index] / (facts.keywords.full || 1)),
    jobVector && laneVector ? meaningValue(cosine(jobVector, laneVector)) : null,
  ];
  const list = breakdown(features, extras.weights?.get(facts.lane.id));
  return { lane: facts.lane, matched, missing: job.skills.filter((s) => !has(s)), parts: list, features, score: total(list) };
}

/**
 * Scores each job against the lanes from shared skills, title words, keywords and, when switched on, meaning.
 * Jobs that score the same stay in newest-first order.
 */
export function rank(jobs: Job[], lanes: LaneFacts[], chosen: string, extras: Extras = {}): Ranked[] {
  const docs = chosen ? jobs.map((j) => tokens(`${j.title} ${j.skills.join(" ")} ${j.snippet}`)) : [];
  const prepared = chosen ? lanes.map((l) => prepare(l, docs)) : [];
  return jobs
    .map((job, i): Ranked => {
      const fits = prepared.map((p) => fit(job, i, p, extras));
      const best = fits.reduce<Fit | undefined>((top, f) => (!top || f.score > top.score ? f : top), undefined);
      if (chosen === ALL_LANES) return { job, fit: best };
      const own = fits.find((f) => f.lane.id === chosen);
      return { job, fit: own, better: own && best && best.score >= own.score + CLEARLY ? best : undefined };
    })
    .sort((a, b) => (b.fit?.score ?? 0) - (a.fit?.score ?? 0) || postedTime(b.job) - postedTime(a.job));
}

/** Kinds of role to show. A job matches a level if its title or its classified seniority says so. */
export const LEVELS: { id: string; label: string; test: (job: Job) => boolean }[] = [
  { id: "intern", label: "Internship", test: (j) => j.seniority === "intern" },
  { id: "coop", label: "Co-op", test: (j) => /\bco-?op\b/i.test(j.title) },
  { id: "summer", label: "Summer", test: (j) => /\bsummer\b/i.test(j.title) },
  { id: "winter", label: "Winter", test: (j) => /\bwinter\b/i.test(j.title) },
  { id: "newgrad", label: "New grad / early career 2027", test: (j) => ["new-grad", "junior"].includes(j.seniority) || (j.seniority !== "intern" && /\b2027\b/.test(j.title)) },
  { id: "mid", label: "Mid", test: (j) => j.seniority === "mid" },
  { id: "senior", label: "Senior", test: (j) => j.seniority === "senior" },
  { id: "staff", label: "Staff", test: (j) => j.seniority === "staff" },
  { id: "seniorstaff", label: "Senior staff / principal", test: (j) => /senior staff|principal|distinguished/i.test(j.title) },
  { id: "manager", label: "Manager / director", test: (j) => j.seniority === "manager" },
];

export const FAMILIES = [
  { id: "software", label: "Software" },
  { id: "ai-data", label: "AI, ML and data" },
  { id: "hardware", label: "Hardware" },
  { id: "product", label: "Product" },
  { id: "quant", label: "Quant" },
] as const;

export interface Filters {
  query: string;
  remoteOnly: boolean;
  earlyCareer?: boolean;
  /** Level ids from LEVELS; a job needs to match any of them. Empty means all levels. */
  levels?: string[];
  /** Family ids from FAMILIES; empty means every kind of role. */
  families?: string[];
  needsSponsorship?: boolean;
}

export function filter(jobs: Job[], window: Window, filters: Filters, now: number): Job[] {
  const words = tokens(filters.query);
  return jobs.filter((job) => {
    if (now - postedTime(job) > window.hours * 3_600_000) return false;
    if (filters.remoteOnly && !job.remote) return false;
    if (filters.earlyCareer && !["intern", "new-grad", "junior"].includes(job.seniority)) return false;
    if (filters.families?.length && !filters.families.includes(job.family ?? "")) return false;
    if (filters.levels?.length && !LEVELS.some((l) => filters.levels!.includes(l.id) && l.test(job))) return false;
    if (filters.needsSponsorship && (job.visa === "no" || job.visa === "restricted")) return false;
    const text = ` ${tokens(`${job.title} ${job.company} ${job.location} ${job.skills.join(" ")}`).join(" ")}`;
    return words.every((w) => text.includes(` ${w}`));
  });
}

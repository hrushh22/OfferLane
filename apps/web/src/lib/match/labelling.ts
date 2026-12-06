import type { Label } from "../vault/db";
import type { Ranked } from "../feed";
import { breakdown } from "./score";

export const TARGET = 300;

const shuffle = (id: string) => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
};

/**
 * The next job to ask about. Asking only about the top of the list would never show what the ranking misses,
 * so questions take turns between the top 20, the next 80 and the rest.
 */
export function nextToLabel(ranked: Ranked[], answered: Map<string, boolean>, skipped: Set<string>): Ranked | undefined {
  const open = (r: Ranked) => r.fit && !answered.has(`${r.fit.lane.id}|${r.job.id}`) && !skipped.has(r.job.id);
  const bands = [ranked.slice(0, 20), ranked.slice(20, 100), ranked.slice(100)].map((band) => band.filter(open));
  const turn = answered.size + skipped.size;
  const band = [0, 1, 2].map((i) => bands[(turn + i) % 3]).find((b) => b.length);
  return band?.reduce((first, r) => (shuffle(r.job.id) < shuffle(first.job.id) ? r : first));
}

export const methods = ["Keywords only (BM25)", "Skills, title, keywords", "With meaning"] as const;

const score = (f: (number | null)[]) => [f[2] ?? 0, breakdown([f[0], f[1], f[2], null]).reduce((s, p) => s + p.points, 0), breakdown(f).reduce((s, p) => s + p.points, 0)];

function ndcg(order: boolean[], k = 10): number {
  const gain = (list: boolean[]) => list.slice(0, k).reduce((sum, good, i) => sum + (good ? 1 / Math.log2(i + 2) : 0), 0);
  return gain(order) / gain([...order].sort((a, b) => Number(b) - Number(a)));
}

export interface Comparison {
  answers: number;
  lanes: number;
  rows: { method: string; ndcg: number; mrr: number }[];
}

/**
 * How well each way of scoring orders the jobs you answered, averaged over lanes. Only answers given with meaning
 * match on are used, so that every method is measured on the same jobs. Ties keep the jobs in id order.
 */
export function compare(labels: Label[]): Comparison | undefined {
  const usable = labels.filter((l) => l.features[3] !== null);
  const lanes = [...new Set(usable.map((l) => l.laneId))]
    .map((id) => usable.filter((l) => l.laneId === id).sort((a, b) => a.jobId.localeCompare(b.jobId)))
    .filter((set) => set.length >= 5 && set.some((l) => l.good) && set.some((l) => !l.good));
  if (!lanes.length) return undefined;
  const rows = methods.map((method, m) => {
    const orders = lanes.map((set) => [...set].sort((a, b) => score(b.features)[m] - score(a.features)[m]).map((l) => l.good));
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    return { method, ndcg: mean(orders.map((o) => ndcg(o))), mrr: mean(orders.map((o) => 1 / (o.indexOf(true) + 1))) };
  });
  return { answers: lanes.reduce((n, set) => n + set.length, 0), lanes: lanes.length, rows };
}

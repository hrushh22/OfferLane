/** The four things a match score counts, each from 0 to 1, and how many points each is worth. */
export const parts = ["Skills", "Title", "Keywords", "Meaning"] as const;
export const defaultWeights = [35, 25, 15, 25];

export interface Part {
  name: (typeof parts)[number];
  points: number;
  max: number;
}

/** `features[3]` is null when meaning match is off; the other parts then share its points. */
export function breakdown(features: (number | null)[], weights: number[] = defaultWeights): Part[] {
  const used = parts.map((name, i) => ({ name, value: features[i], weight: weights[i] })).filter((p) => p.value !== null);
  const total = used.reduce((sum, p) => sum + p.weight, 0) || 1;
  return used.map((p) => ({ name: p.name, points: (100 * p.weight * p.value!) / total, max: (100 * p.weight) / total }));
}

export const total = (list: Part[]) => Math.round(list.reduce((sum, p) => sum + p.points, 0));

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return dot / (Math.sqrt(aa * bb) || 1);
}

/** Even unrelated English texts sit near 0.5 with this model, so the scale starts there. */
export const meaningValue = (similarity: number) => Math.min(1, Math.max(0, (similarity - 0.5) / 0.35));

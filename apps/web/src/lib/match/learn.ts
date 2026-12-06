import { defaultWeights } from "./score";

export interface Example {
  features: (number | null)[];
  good: boolean;
}

const NEEDED = 6;

/**
 * Learning to rank, on this device: a small logistic regression over the score's own parts, refitted from your
 * "good fit" and "not for me" answers. It only moves the weights, so every score can still be explained.
 * Returns undefined until there are enough answers of both kinds.
 */
export function learnWeights(examples: Example[]): number[] | undefined {
  if (examples.length < NEEDED || examples.every((e) => e.good) || examples.every((e) => !e.good)) return undefined;
  const w = [0, 0, 0, 0];
  let bias = 0;
  for (let step = 0; step < 500; step++) {
    const grad = w.map((v) => 0.01 * v);
    let biasGrad = 0;
    for (const { features, good } of examples) {
      const x = features.map((f) => f ?? 0);
      const p = 1 / (1 + Math.exp(-(bias + x.reduce((sum, v, i) => sum + v * w[i], 0))));
      const error = (p - (good ? 1 : 0)) / examples.length;
      x.forEach((v, i) => (grad[i] += error * v));
      biasGrad += error;
    }
    grad.forEach((g, i) => (w[i] -= 0.5 * g));
    bias -= 0.5 * biasGrad;
  }
  const useful = w.map((v) => Math.max(0, v));
  const sum = useful.reduce((a, b) => a + b, 0);
  if (!sum) return undefined;
  // Your answers count for more as they add up, but never replace the starting weights entirely.
  const trust = Math.min(0.7, examples.length / 50);
  return defaultWeights.map((d, i) => (1 - trust) * d + (trust * 100 * useful[i]) / sum);
}

import type { VaultItem } from "@offerlane/schema";

export const tokens = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+(?:[+#]+)?/g) ?? [];

/** BM25 over vault facts. Each result is a whole fact, so it carries its own sources for citation. */
export function search(items: VaultItem[], query: string, limit = 8): { item: VaultItem; score: number }[] {
  const docs = items.map((item) => tokens(`${item.text} ${item.title} ${item.organisation}`));
  const average = docs.reduce((sum, d) => sum + d.length, 0) / (docs.length || 1);
  const terms = [...new Set(tokens(query))];
  const weight = new Map(
    terms.map((t) => {
      const containing = docs.filter((d) => d.includes(t)).length;
      return [t, Math.log(1 + (docs.length - containing + 0.5) / (containing + 0.5))];
    }),
  );
  return items
    .map((item, i) => {
      const score = terms.reduce((sum, t) => {
        const n = docs[i].filter((w) => w === t).length;
        return sum + (weight.get(t)! * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * docs[i].length) / average) || 1);
      }, 0);
      return { item, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

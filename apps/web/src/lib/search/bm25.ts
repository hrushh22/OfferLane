import type { VaultItem } from "@offerlane/schema";

export const tokens = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+(?:[+#]+)?/g) ?? [];

/** BM25 scores of each document for the query, with the most each could reach if it held every term. */
export function bm25(docs: string[][], query: string): { scores: number[]; full: number } {
  const average = docs.reduce((sum, d) => sum + d.length, 0) / (docs.length || 1);
  const weight = [...new Set(tokens(query))].map((term) => {
    const containing = docs.filter((d) => d.includes(term)).length;
    return { term, idf: Math.log(1 + (docs.length - containing + 0.5) / (containing + 0.5)), containing };
  });
  const scores = docs.map((doc) =>
    weight.reduce((sum, { term, idf }) => {
      const n = doc.filter((w) => w === term).length;
      return sum + (idf * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * doc.length) / average) || 1);
    }, 0),
  );
  // "Full" counts only terms that some document holds, once each, so a long wish list isn't a penalty.
  return { scores, full: weight.reduce((sum, w) => sum + (w.containing ? w.idf : 0), 0) };
}

/** BM25 over vault facts. Each result is a whole fact, so it carries its own sources for citation. */
export function search(items: VaultItem[], query: string, limit = 8): { item: VaultItem; score: number }[] {
  const { scores } = bm25(items.map((item) => tokens(`${item.text} ${item.title} ${item.organisation}`)), query);
  return items
    .map((item, i) => ({ item, score: scores[i] }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

import { findSkills, mentionsSkill } from "../skills";

const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));

/** Capitalised words that don't merely open a sentence: usually names of tools, products, places or employers. */
const names = (text: string) =>
  text
    .split(/(?<=[.!?;:])\s+/)
    .flatMap((sentence) => sentence.split(/[\s,()/"“”]+/).slice(1))
    .map((w) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d+#]+$/gu, ""))
    .filter((w) => /\p{Lu}/u.test(w));

/**
 * What an edited line claims that your resume doesn't show. Numbers must come from the line's own source; skills and
 * names may come from anywhere in the lane. These are code checks: they can't tell whether a sentence changed meaning.
 */
export function unsupported(text: string, source: string, facts: string[]): string[] {
  if (text === source) return [];
  const all = facts.join("\n");
  const had = new Set(numbers(source));
  const found = [
    ...numbers(text).filter((n) => !had.has(n)),
    ...findSkills(text).filter((s) => !mentionsSkill(source, s) && !mentionsSkill(all, s)),
    ...names(text).filter((w) => !`${source}\n${all}`.toLowerCase().includes(w.toLowerCase())),
  ];
  return found.filter((f, i) => found.findIndex((g) => g.toLowerCase() === f.toLowerCase()) === i);
}

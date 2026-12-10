import { findSkills, mentionsSkill } from "../skills";

const GLUE = new Set("a an the and or of to for in on at by with from as that which it its their this these into across per via using used use while when where then also is are was were be been".split(" "));
const SAME = [["use", "utilize", "utilise", "employ", "leverage"], ["build", "develop", "create"], ["improve", "enhance"], ["cut", "reduce", "lower", "decrease"], ["analyse", "analyze"], ["fix", "resolve"]];
const IRREGULAR: Record<string, string> = { built: "build", made: "make", led: "lead", ran: "run", wrote: "write", written: "write", drove: "drive", driven: "drive", grew: "grow", taught: "teach", sold: "sell", won: "win", held: "hold", kept: "keep", took: "take", brought: "bring" };
/** Words that limit a claim. A rewrite may not lose one. */
const LIMITS = [/\bhelp/i, /\bassist/i, /\bsupport/i, /\bcontribut/i, /\bcollaborat/i, /\bteam\b/i, /\bpart of\b/i, /\bco-/i, /\b(not|no|never)\b|n't\b/i, /\b(about|approximately|almost|nearly|up to|roughly)\b|~/i, /\bprototype/i, /\bintern/i];

function stem(word: string): string {
  const w = IRREGULAR[word] ?? word;
  const cut = w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w;
  return cut.replace(/(.)\1$/, "$1").replace(/e$/, "").replace(/i$/, "y");
}
const family = new Map(SAME.flatMap((group) => group.map((w) => [stem(w), stem(group[0])] as const)));
const root = (word: string) => family.get(stem(word)) ?? stem(word);

const words = (text: string) => text.toLowerCase().match(/\p{L}[\p{L}+#']*/gu) ?? [];
const numbers = (text: string) => (text.toLowerCase().match(/\d+(?:[.,]\d+)*(?:\s?(?:%|\+|x\b|k\b|m\b|b\b))?/g) ?? []).map((n) => n.replace(/[,\s]/g, ""));

/**
 * Why a rewrite can't replace a line: anything it says that the line itself doesn't. Strict on purpose, so a
 * fair rewording can be turned down too. An empty list means it passed.
 */
export function verify(text: string, source: string): string[] {
  if (text === source) return [];
  const reasons: string[] = [];
  if (!text.trim()) return ["empty"];
  if (/\n/.test(text.trim())) reasons.push("more than one line");
  if (text.length > source.length + 30) reasons.push("much longer than your line");

  const skills = findSkills(text).filter((s) => !mentionsSkill(source, s));
  if (skills.length) reasons.push(`new skill: ${skills.join(", ")}`);

  // Numbers must be the line's own, in the line's order.
  const had = numbers(source);
  let from = 0;
  const bad = numbers(text).filter((n) => {
    const at = had.indexOf(n, from);
    if (at >= 0) from = at + 1;
    return at < 0;
  });
  if (bad.length) reasons.push(`new or moved number: ${bad.join(", ")}`);

  const known = new Set(words(source).map(root));
  const added = words(text).filter((w) => !GLUE.has(w) && !known.has(root(w)));
  if (added.length) reasons.push(`words your line doesn't have: ${[...new Set(added)].join(", ")}`);

  if (LIMITS.some((limit) => limit.test(source) && !limit.test(text))) reasons.push("drops a word that limits the claim");
  return reasons;
}

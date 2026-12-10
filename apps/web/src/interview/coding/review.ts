import type { Language, Problem } from "./problems";

export interface CodingReview {
  verdict: "correct" | "partly correct" | "wrong";
  difficulty: "Easy" | "Medium" | "Hard";
  topics: string[];
  failed: string[];
  yourComplexity: string;
  bestComplexity: { time: string; space: string };
  approach: string;
  advice: string[];
}

const LABELS = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
const LOOPS = /\b(?:for|while)\b|\.(?:map|forEach|filter|reduce|some|every|find|findIndex|indexOf|includes)\(/g;
const SORTS = /\.sort\b|\bsorted\(|\.sort\(/;
const LONG_LINES = 60;

function verdictFor(passed: number, total: number): CodingReview["verdict"] {
  if (total > 0 && passed >= total) return "correct";
  return total > 0 && passed / total >= 0.4 ? "partly correct" : "wrong";
}

/** Drops comments and string contents so words inside them are not counted. */
function clean(code: string, language: Language): string {
  const noStrings = code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g, '""');
  return language === "python"
    ? noStrings.replace(/#.*$/gm, "")
    : noStrings.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

/** Deepest nesting of loops (for, while and array callbacks), found from indentation. */
export function loopDepth(code: string, language: Language): number {
  const stack: { indent: number; count: number }[] = [];
  let deepest = 0;
  for (const line of clean(code, language).split("\n")) {
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop();
    const here = (line.match(LOOPS) ?? []).length;
    deepest = Math.max(deepest, stack.reduce((n, s) => n + s.count, 0) + here);
    if (here) stack.push({ indent, count: here });
  }
  return deepest;
}

export function estimateComplexity(code: string, language: Language): string {
  const text = clean(code, language);
  const depth = loopDepth(code, language);
  const sorts = SORTS.test(text);
  if (depth >= 4) return "O(n^4) or worse";
  if (depth === 3) return "O(n^3)";
  if (depth === 2) return "O(n^2)";
  if (sorts) return "O(n log n)";
  return depth === 1 ? "O(n)" : "O(1)";
}

function rank(time: string): number {
  if (/\^\s*[3-9]|worse/.test(time)) return 4;
  if (/\^\s*2/.test(time)) return 3;
  if (/log/.test(time)) return 2;
  return /O\(1\)/.test(time) ? 0 : 1;
}

const squash = (s: string) => s.replace(/\s+/g, "");

export function reviewCode(problem: Problem, language: Language, code: string, passed: number, total: number, failed: string[]): CodingReview {
  const verdict = verdictFor(passed, total);
  const unfinished = squash(code) === squash(problem.starter[language]) || !/\breturn\b/.test(code);
  const yourComplexity = unfinished ? "not known yet" : estimateComplexity(code, language);
  const best = problem.complexity;
  const advice: string[] = [];
  const lines = code.split("\n").filter((l) => l.trim()).length;

  if (unfinished) {
    advice.push("The code is still the starter, or it never returns a value. Write the solution and return the result.");
  } else if (rank(yourComplexity) > rank(best.time)) {
    advice.push(`Your code looks like about ${yourComplexity} (a rough estimate from the loops). A better approach is ${best.time}: ${problem.approach}`);
  } else if (verdict === "correct") {
    advice.push(`Your code looks like about ${yourComplexity}, in line with the best ${best.time} (a rough estimate).`);
  }
  if (verdict !== "correct" && failed.length) advice.push("Re-read the failed tests above and trace your code by hand on the first one.");
  if (lines > LONG_LINES) advice.push(`The solution is ${lines} lines long. Shorter code is easier to explain; look for a simpler approach.`);
  advice.push(...problem.tips);

  return {
    verdict,
    difficulty: LABELS[problem.difficulty],
    topics: problem.topics,
    failed,
    yourComplexity,
    bestComplexity: best,
    approach: problem.approach,
    advice,
  };
}

export function reviewText(r: CodingReview): string {
  return [
    `Verdict: ${r.verdict}`,
    `Difficulty: ${r.difficulty}`,
    `Topics: ${r.topics.join(", ")}`,
    ...(r.failed.length ? ["Failed tests:", ...r.failed.map((f) => `- ${f}`)] : []),
    `Your complexity (rough estimate): ${r.yourComplexity}`,
    `Best complexity: time ${r.bestComplexity.time}, space ${r.bestComplexity.space}`,
    `Strong approach: ${r.approach}`,
    "Advice:",
    ...r.advice.map((a) => `- ${a}`),
  ].join("\n");
}

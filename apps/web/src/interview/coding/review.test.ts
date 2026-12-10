import { describe, expect, it } from "vitest";
import { PROBLEMS } from "./problems";
import { estimateComplexity, reviewCode, reviewText } from "./review";

const p = PROBLEMS.find((x) => x.id === "distinct-window")!;

describe("coding review", () => {
  it("sets the verdict from tests passed", () => {
    const v = (passed: number, total: number) => reviewCode(p, "javascript", p.solution.javascript, passed, total, []).verdict;
    expect(v(7, 7)).toBe("correct");
    expect(v(4, 7)).toBe("partly correct");
    expect(v(1, 7)).toBe("wrong");
    expect(v(0, 7)).toBe("wrong");
  });

  it("estimates complexity from loops and sorting", () => {
    expect(estimateComplexity("function f(a) {\n  return 1;\n}", "javascript")).toBe("O(1)");
    expect(estimateComplexity("function f(a) {\n  for (const x of a) {\n    s += x;\n  }\n}", "javascript")).toBe("O(n)");
    expect(estimateComplexity("function f(a) {\n  for (let i = 0; i < a.length; i++) {\n    for (let j = 0; j < i; j++) {\n      s++;\n    }\n  }\n}", "javascript")).toBe("O(n^2)");
    expect(estimateComplexity("def f(a):\n    for x in a:\n        for y in a:\n            pass", "python")).toBe("O(n^2)");
    expect(estimateComplexity("function f(a) { return [...a].sort((x, y) => x - y); }", "javascript")).toBe("O(n log n)");
    expect(estimateComplexity("def f(a):\n    return sorted(a)", "python")).toBe("O(n log n)");
    expect(estimateComplexity("// for while\nconst s = 'for';\nreturn 1;", "javascript")).toBe("O(1)");
  });

  it("says so when the code is slower than the best approach", () => {
    const slow = "function longestDistinct(t) {\n  let best = 0;\n  for (let i = 0; i < t.length; i++) {\n    for (let j = i; j < t.length; j++) {\n      best = Math.max(best, j - i);\n    }\n  }\n  return best;\n}";
    const r = reviewCode(p, "javascript", slow, 3, 7, ["x"]);
    expect(r.yourComplexity).toBe("O(n^2)");
    expect(r.advice.join(" ")).toContain("better approach is O(n)");
  });

  it("flags starter code and very long code", () => {
    expect(reviewCode(p, "javascript", p.starter.javascript, 1, 7, []).advice[0]).toContain("starter");
    const long = p.solution.javascript + "\n" + "const a = 1;\n".repeat(70);
    expect(reviewCode(p, "javascript", long, 7, 7, []).advice.join(" ")).toContain("lines long");
  });

  it("gives every problem a difficulty, topics, approach, complexity and tips", () => {
    for (const q of PROBLEMS) {
      expect(["easy", "medium", "hard"]).toContain(q.difficulty);
      expect(q.topics.length).toBeGreaterThan(0);
      expect(q.approach.length).toBeGreaterThan(20);
      expect(q.complexity.time).toMatch(/^O\(/);
      expect(q.complexity.space).toMatch(/^O\(/);
      expect(q.tips.length).toBeGreaterThanOrEqual(2);
      expect(q.tips.length).toBeLessThanOrEqual(3);
    }
  });

  it("includes the difficulty, topics and failures in the text report", () => {
    const text = reviewText(reviewCode(p, "javascript", p.solution.javascript, 5, 7, ["[1] -> expected 2, got 3"]));
    expect(text).toContain("Difficulty: Medium");
    expect(text).toContain("Topics: Hash map, Sliding window, Arrays");
    expect(text).toContain("expected 2, got 3");
    expect(text).toContain("partly correct");
  });
});

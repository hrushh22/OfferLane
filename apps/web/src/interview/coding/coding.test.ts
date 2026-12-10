import { describe, expect, it } from "vitest";
import { keyEdit } from "./editing";
import { matches, runJs } from "./execute";
import { PROBLEMS } from "./problems";

describe("coding problems", () => {
  it("has 6 to 8 problems with unique ids, each with visible and hidden tests", () => {
    expect(PROBLEMS.length).toBeGreaterThanOrEqual(6);
    expect(PROBLEMS.length).toBeLessThanOrEqual(8);
    expect(new Set(PROBLEMS.map((p) => p.id)).size).toBe(PROBLEMS.length);
    for (const p of PROBLEMS) {
      expect(p.tests.some((t) => t.hidden)).toBe(true);
      expect(p.tests.some((t) => !t.hidden)).toBe(true);
    }
  });

  it.each(PROBLEMS)("$title: the reference solution passes and the starter does not", (p) => {
    for (const test of p.tests) {
      const { value, error } = runJs(p.solution.javascript, p.entry.javascript, test.args);
      expect(error).toBeUndefined();
      expect(matches(value, test.expected), `${JSON.stringify(test.args).slice(0, 80)} gave ${JSON.stringify(value)}`).toBe(true);
    }
    expect(p.tests.every((t) => matches(runJs(p.starter.javascript, p.entry.javascript, t.args).value, t.expected))).toBe(false);
  });
});

describe("running and editing", () => {
  it("reports errors and captures printed output", () => {
    expect(runJs("function f() { console.log('hi'); throw new Error('no') }", "f", [])).toEqual({ error: "Error: no", logs: '"hi"\n' });
    expect(runJs("const x = 1", "f", []).error).toContain("named f");
    expect(matches(NaN, 0)).toBe(false);
  });

  it("indents after an opening bracket and outdents with shift tab", () => {
    expect(keyEdit("a {}", 3, 3, "Enter", false, "  ")).toMatchObject({ insert: "\n  \n", start: 6 });
    expect(keyEdit("def f():", 8, 8, "Enter", false, "    ")?.insert).toBe("\n    ");
    expect(keyEdit("x", 1, 1, "Tab", false, "    ")?.insert).toBe("   ");
    expect(keyEdit("  a\n  b", 0, 7, "Tab", true, "  ")).toMatchObject({ insert: "a\nb", start: 0, end: 3 });
  });
});

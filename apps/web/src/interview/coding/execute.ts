/** Running and judging one test. Used inside the worker, and directly by the unit tests. */
export interface Outcome {
  value?: unknown;
  error?: string;
  logs: string;
}

const MAX_LOG = 2000;

export function runJs(code: string, entry: string, args: unknown[]): Outcome {
  let logs = "";
  const log = (...parts: unknown[]) => {
    if (logs.length < MAX_LOG) logs += parts.map(show).join(" ") + "\n";
  };
  try {
    const load = new Function("console", `${code}\n;return typeof ${entry} === "function" ? ${entry} : undefined;`);
    const fn = load({ log, info: log, warn: log, error: log, debug: log }) as ((...a: unknown[]) => unknown) | undefined;
    if (!fn) return { error: `Define a function named ${entry}.`, logs };
    const value: unknown = fn(...structuredClone(args));
    // Send back plain data only, so the result can always cross the worker boundary.
    return { value: plain(value), logs };
  } catch (e) {
    return { error: e instanceof Error ? `${e.name}: ${e.message}` : String(e), logs };
  }
}

function plain(value: unknown): unknown {
  try {
    return structuredClone(value);
  } catch {
    return String(value);
  }
}

export function show(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || value === undefined) return String(value);
  try {
    return JSON.stringify(value, (_, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v)) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Deep equality, with a small tolerance for numbers. */
export function matches(actual: unknown, expected: unknown): boolean {
  if (typeof expected === "number") return typeof actual === "number" && Math.abs(actual - expected) <= 1e-4;
  if (Array.isArray(expected))
    return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => matches(actual[i], e));
  return actual === expected;
}

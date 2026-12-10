import { runJs, type Outcome } from "./execute";
import type { Language } from "./problems";

export const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";

export interface Job {
  language: Language;
  code: string;
  entry: string;
  tests: unknown[][];
}

export type Reply = { type: "ready" } | { type: "result"; outcome: Outcome } | { type: "fatal"; error: string };

const PY_HARNESS = `
import contextlib, io, json, traceback
def run_case(code, entry, args_json):
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out):
            scope = {"__name__": "solution"}
            exec(compile(code, "solution.py", "exec"), scope)
            if not callable(scope.get(entry)):
                raise NameError("Define a function named " + entry + ".")
            value = scope[entry](*json.loads(args_json))
        return json.dumps({"value": value, "logs": out.getvalue()[:2000]}, allow_nan=False)
    except BaseException as e:
        message = "".join(traceback.format_exception_only(type(e), e)).strip()
        return json.dumps({"error": message, "logs": out.getvalue()[:2000]})
`;

type RunCase = (code: string, entry: string, args: string) => string;

let python: Promise<RunCase> | undefined;

async function loadPython(): Promise<RunCase> {
  const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE_URL}pyodide.mjs`);
  const py = await loadPyodide({ indexURL: PYODIDE_URL });
  py.runPython(PY_HARNESS);
  return py.globals.get("run_case") as RunCase;
}

const send = (reply: Reply) => self.postMessage(reply);

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const runCase = data.language === "python" ? await (python ??= loadPython()) : undefined;
    // The time limit starts here, so downloading Python does not count against it.
    send({ type: "ready" });
    for (const args of data.tests) {
      const outcome = runCase
        ? (JSON.parse(runCase(data.code, data.entry, JSON.stringify(args))) as Outcome)
        : runJs(data.code, data.entry, args);
      send({ type: "result", outcome });
    }
  } catch (e) {
    send({ type: "fatal", error: e instanceof Error ? e.message : String(e) });
  }
};

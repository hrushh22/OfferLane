import { useEffect, useRef, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { CodeEditor } from "./CodeEditor";
import { matches, show, type Outcome } from "./execute";
import { PROBLEMS, type Language, type TestCase } from "./problems";
import { CodingFeedback } from "./CodingFeedback";
import { reviewCode, type CodingReview } from "./review";
import { createRunner } from "./runner";

export interface CodingResult {
  title: string;
  language: "javascript" | "python";
  passed: number;
  total: number;
  code: string;
  seconds: number;
  review: CodingReview;
}

interface Props {
  seed: number;
  onDone: (r: CodingResult) => void;
  onLeave: () => void;
}

interface Report {
  kind: "run" | "submit";
  review?: CodingReview;
  rows: { test: TestCase; outcome: Outcome; ok: boolean }[];
}

const MINUTES = { easy: 20, medium: 30, hard: 40 } as const;
const QUIET = "border border-line bg-transparent text-text";

export function CodingRound(props: Props) {
  return <Round key={props.seed} {...props} />;
}

function Round({ seed, onDone, onLeave }: Props) {
  const problem = PROBLEMS[Math.abs(Math.trunc(seed) || 0) % PROBLEMS.length]!;
  const limit = MINUTES[problem.difficulty] * 60;
  const [language, setLanguage] = useState<Language>("javascript");
  const [codes, setCodes] = useState(problem.starter);
  const [busy, setBusy] = useState<"" | "loading" | "running">("");
  const [report, setReport] = useState<Report>();
  const [result, setResult] = useState<CodingResult>();
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  const runner = useRef<ReturnType<typeof createRunner>>(undefined);
  const autoSubmitted = useRef(false);
  const timeUp = seconds >= limit;
  const left = Math.max(0, limit - seconds);
  const code = codes[language];

  useEffect(() => {
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(id);
  }, [startedAt]);

  useEffect(() => () => runner.current?.dispose(), []);

  async function execute(kind: Report["kind"]) {
    const tests = kind === "run" ? problem.tests.filter((t) => !t.hidden) : problem.tests;
    const spent = Math.min(limit, Math.floor((Date.now() - startedAt) / 1000));
    setBusy(language === "python" ? "loading" : "running");
    setReport(undefined);
    runner.current ??= createRunner();
    const outcomes = await runner.current.run(
      { language, code, entry: problem.entry[language], tests: tests.map((t) => t.args) },
      () => setBusy("running"),
    );
    const rows = tests.map((test, i) => {
      const outcome = outcomes[i] ?? { error: "Not run.", logs: "" };
      return { test, outcome, ok: outcome.error === undefined && matches(outcome.value, test.expected) };
    });
    setBusy("");
    if (kind === "submit") {
      const passed = rows.filter((r) => r.ok).length;
      const failed = rows
        .filter((r) => !r.ok && !r.test.hidden)
        .map(({ test, outcome }) => `${test.args.map(show).join(", ")} -> expected ${show(test.expected)}, ${outcome.error ? `error: ${outcome.error}` : `got ${show(outcome.value)}`}`);
      const hiddenFailed = rows.filter((r) => !r.ok && r.test.hidden).length;
      if (hiddenFailed) failed.push(`${hiddenFailed} hidden ${hiddenFailed === 1 ? "test" : "tests"} failed`);
      const review = reviewCode(problem, language, code, passed, rows.length, failed);
      setReport({ kind, rows, review });
      setResult({ title: problem.title, language, passed, total: rows.length, code, seconds: spent, review });
    } else setReport({ kind, rows });
  }

  // When the clock runs out, submit whatever is in the editor once.
  useEffect(() => {
    if (timeUp && !busy && !autoSubmitted.current) {
      autoSubmitted.current = true;
      if (!result) void execute("submit");
    }
  });

  const edit = (next: string) => {
    setCodes((c) => ({ ...c, [language]: next }));
    setResult(undefined);
  };

  return (
    <div className="@container h-full min-h-0">
      <div className="flex h-full flex-col gap-3 overflow-auto @3xl:flex-row @3xl:overflow-hidden">
        <Card className="shrink-0 space-y-4 text-sm @3xl:w-2/5 @3xl:shrink @3xl:overflow-auto">
          <h2 className="text-lg font-semibold">{problem.title}</h2>
          {problem.statement.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {problem.examples.map((ex, i) => (
            <div key={ex.input}>
              <h3 className="mb-1 font-medium">Example {i + 1}</h3>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-bg p-3 text-xs">
                {`Input:  ${ex.input}\nOutput: ${ex.output}`}
              </pre>
              {ex.note && <p className="mt-1 text-muted">{ex.note}</p>}
            </div>
          ))}
          <div>
            <h3 className="mb-1 font-medium">Constraints</h3>
            <ul className="list-disc pl-5 text-muted">
              {problem.constraints.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        </Card>

        <Card className="flex shrink-0 flex-col overflow-hidden p-0 @3xl:min-h-0 @3xl:min-w-0 @3xl:flex-1 @3xl:shrink">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-2">
            <select
              aria-label="Language"
              className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm"
              value={language}
              disabled={!!busy || timeUp}
              onChange={(e) => {
                setLanguage(e.target.value as Language);
                setReport(undefined);
                setResult(undefined);
              }}
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
            </select>
            <span role="timer" aria-label="Time left" className={`font-mono text-sm tabular-nums ${left <= 300 ? "text-warn" : "text-muted"}`}>
              {timeUp ? "Time is up" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
            </span>
            <div className="ml-auto flex gap-2">
              <Button className={QUIET} onClick={onLeave}>Leave</Button>
              <Button className={QUIET} disabled={!!busy || timeUp} onClick={() => void execute("run")}>Run</Button>
              <Button disabled={!!busy || timeUp} onClick={() => void execute("submit")}>Submit</Button>
              {result && <Button disabled={!!busy} onClick={() => onDone(result)}>Finish round</Button>}
            </div>
          </div>
          <div className="h-80 shrink-0 @3xl:h-auto @3xl:min-h-0 @3xl:flex-1 @3xl:shrink">
            <CodeEditor key={language} value={code} onChange={edit} indent={language === "python" ? "    " : "  "} readOnly={timeUp} />
          </div>
          <div className="max-h-[45%] min-h-24 overflow-auto border-t border-line p-3 text-sm" aria-live="polite">
            <Results busy={busy} report={report} />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Results({ busy, report }: { busy: string; report: Report | undefined }) {
  if (busy === "loading") return <p className="text-muted">Loading Python. The first time can take a little while.</p>;
  if (busy) return <p className="text-muted">Running tests.</p>;
  if (!report) return <p className="text-muted">Run checks the example tests. Submit also checks hidden tests.</p>;
  const passed = report.rows.filter((r) => r.ok).length;
  return (
    <div className="space-y-2">
      <p className={`font-medium ${passed === report.rows.length ? "text-good" : "text-warn"}`}>
        {report.kind === "run" ? "Run" : "Submission"}: {passed} of {report.rows.length} tests passed
      </p>
      <ul className="space-y-2">
        {report.rows.map(({ test, outcome, ok }, i) => (
          <li key={i} className="rounded-lg border border-line p-2">
            <Badge tone={ok ? "good" : "warn"}>{ok ? "Passed" : "Failed"}</Badge>
            <span className="ml-2">
              {test.hidden ? "Hidden test" : "Test"} {i + 1}
            </span>
            {/* Hidden tests show the error type only, never their input, output or logs. */}
            {test.hidden ? (
              outcome.error && <p className="mt-1 text-xs text-muted">{outcome.error.startsWith("Time limit") ? outcome.error : "Raised an error."}</p>
            ) : (
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all text-xs text-muted">
                {`Input:    ${test.args.map(show).join(", ")}\nExpected: ${show(test.expected)}\n` +
                  (outcome.error ?? `Got:      ${show(outcome.value)}`) +
                  (outcome.logs ? `\nPrinted:\n${outcome.logs}` : "")}
              </pre>
            )}
          </li>
        ))}
      </ul>
      {report.review && <CodingFeedback review={report.review} />}
    </div>
  );
}

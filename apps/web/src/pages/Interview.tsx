import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Avatar } from "../interview/Avatar";
import { bodyText, type BodySummary } from "../interview/body";
import { CameraPanel } from "../interview/CameraPanel";
import { useCamera } from "../interview/useCamera";
import { assess, CRITERIA, fullAnswer, LABELS, reportText, summarise, type Evaluation } from "../interview/evaluator";
import { followUp, plan } from "../interview/interviewer";
import { canListen, listen, speak } from "../interview/speech";
import type { Exchange, InterviewType, Mode, Question } from "../interview/types";
import { canRunModel, loadModel, MODEL, type Chat } from "../lib/ai/llm";
import type { Vault } from "../lib/vault/db";
import { getProfile } from "../lib/vault/profile";

const FIELD = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm";
const QUIET = "border border-line bg-surface text-text";

function Feedback({ result, look }: { result: Evaluation; look?: BodySummary }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-2">
        {CRITERIA.map((c) => (
          <Badge key={c} tone={result.scores[c] >= 4 ? "good" : result.scores[c] <= 2 ? "warn" : "neutral"}>
            {LABELS[c]} {result.scores[c]}/5
          </Badge>
        ))}
      </div>
      {result.quote && <blockquote className="border-l-2 border-line pl-3 text-muted">"{result.quote}"</blockquote>}
      <p>
        <span className="font-medium">Improve:</span> {result.improvement}
      </p>
      {look && (
        <p>
          <span className="font-medium">On camera:</span> {bodyText(look)}.{look.tips.length > 0 && ` ${look.tips.join(". ")}.`}
        </p>
      )}
    </div>
  );
}

export function Interview({ vault }: { vault: Vault }) {
  const data = useLiveQuery(async () => {
    const lanes = await vault.lanes.orderBy("name").toArray();
    const shared = (await getProfile(vault)).itemIds;
    const resumes = await Promise.all(
      lanes.map(async (lane) => ({ lane, items: (await vault.items.bulkGet([...new Set([...lane.itemIds, ...shared])])).filter((i) => i !== undefined) })),
    );
    return { resumes, jobs: await vault.applications.toArray() };
  }, [vault]);

  const [laneId, setLaneId] = useState("");
  const [jobId, setJobId] = useState("");
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [type, setType] = useState<InterviewType>("mixed");
  const [mode, setMode] = useState<Mode>("mock");
  const [count, setCount] = useState(5);

  const [chat, setChat] = useState<Chat>();
  const [modelStatus, setModelStatus] = useState("");

  const [stage, setStage] = useState<"setup" | "asking" | "feedback" | "report">("setup");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [done, setDone] = useState<Exchange[]>([]);
  const [results, setResults] = useState<Evaluation[]>([]);
  const [open, setOpen] = useState<Exchange>(); // waiting on its follow-up
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [mic, setMic] = useState(false);
  const [micError, setMicError] = useState("");
  const stopSpeech = useRef<() => void>(() => {});
  const stopMic = useRef<() => void>(() => {});
  const camera = useCamera();
  const [looks, setLooks] = useState<(BodySummary | undefined)[]>([]);
  const run = useRef(0); // a restart makes replies still on the way stale

  useEffect(
    () => () => {
      run.current++;
      stopSpeech.current();
      stopMic.current();
    },
    [],
  );

  if (!data) return null;
  const resume = data.resumes.find((r) => r.lane.id === laneId) ?? data.resumes[0];
  if (!resume) return <Card className="text-sm text-muted">Add a resume first, on the Profile tab.</Card>;
  const job = data.jobs.find((j) => j.id === jobId);
  const title = [job?.title ?? (role.trim() || resume.lane.targetTitles[0] || "this role"), job?.company ?? company.trim()].filter(Boolean).join(" at ");
  const context = resume.items.map((i) => `${i.title} ${i.text}`);
  const index = done.length - (stage === "feedback" ? 1 : 0);
  const question = questions[index];
  const prompt = open?.followUp ?? question?.text ?? "";

  const say = (text: string, quiet = muted) => {
    stopSpeech.current();
    stopSpeech.current = speak(text, quiet, setSpeaking);
  };
  const silence = () => {
    stopSpeech.current();
    stopMic.current();
  };

  async function start() {
    const id = ++run.current;
    setBusy(true);
    const planned = await plan(
      { items: resume!.items, role: job?.title ?? (role.trim() || resume!.lane.targetTitles[0] || ""), company: job?.company ?? company, notes: job?.notes, type, count },
      chat,
    );
    if (id !== run.current) return;
    setQuestions(planned);
    setDone([]);
    setResults([]);
    setLooks([]);
    camera.meter.reset();
    setOpen(undefined);
    setAnswer("");
    setStage("asking");
    setBusy(false);
    say(planned[0]!.text);
  }

  function next(from: number) {
    const upcoming = questions[from];
    if (!upcoming) {
      silence();
      setStage("report");
      return;
    }
    camera.meter.reset();
    setStage("asking");
    say(upcoming.text);
  }

  async function submit(skip = false) {
    const id = run.current;
    silence();
    setBusy(true);
    const text = skip ? "" : answer.trim();
    if (!open && !skip) {
      const more = await followUp(question!, text, chat);
      if (id !== run.current) return;
      if (more) {
        setOpen({ question: question!, answer: text, followUp: more });
        setAnswer("");
        setBusy(false);
        say(more);
        return;
      }
    }
    const exchange: Exchange = open ? { ...open, followUpAnswer: text } : { question: question!, answer: text };
    const result = await assess(exchange, context, chat);
    if (id !== run.current) return;
    setDone([...done, exchange]);
    setResults([...results, result]);
    setLooks([...looks, camera.meter.summary()]);
    setOpen(undefined);
    setAnswer("");
    setBusy(false);
    if (mode === "mock") setStage("feedback");
    else next(done.length + 1);
  }

  function toggleMic() {
    if (mic) return stopMic.current();
    stopSpeech.current();
    setMicError("");
    setMic(true);
    stopMic.current = listen(
      (heard) => setAnswer((a) => (a ? `${a} ${heard}` : heard)),
      (error) => {
        setMic(false);
        setMicError(error ?? "");
      },
    );
  }

  function leave() {
    run.current++;
    silence();
    setBusy(false);
    setStage("setup");
  }

  async function useModel() {
    setModelStatus("Starting the download…");
    try {
      const loaded = await loadModel(setModelStatus);
      setChat(() => loaded);
      setModelStatus("");
    } catch (error) {
      setModelStatus(`${error instanceof Error ? error.message : "The model did not load."} The interview still works without it.`);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([reportText(title, done, results) + looks.map((l, i) => (l ? `\nQuestion ${i + 1} on camera: ${bodyText(l)}` : "")).join("")], { type: "text/plain" }));
    Object.assign(document.createElement("a"), { href: url, download: "interview-report.txt" }).click();
    URL.revokeObjectURL(url);
  }

  if (stage === "setup")
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Avatar mood="idle" />
          <CameraPanel camera={camera} />
        </div>
        <Card className="space-y-3 text-sm">
          <h2 className="text-base font-semibold">Practise an interview</h2>
          <label className="block">
            Resume
            <select className={FIELD} value={resume.lane.id} onChange={(e) => setLaneId(e.target.value)}>
              {data.resumes.map((r) => (
                <option key={r.lane.id} value={r.lane.id}>
                  {r.lane.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Tracked job
            <select className={FIELD} value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">None, I will type the role</option>
              {data.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} {j.company && `at ${j.company}`}
                </option>
              ))}
            </select>
          </label>
          {!job && (
            <div className="grid grid-cols-2 gap-2">
              <label>
                Role
                <input className={FIELD} value={role} placeholder={resume.lane.targetTitles[0] ?? "ML Engineer"} onChange={(e) => setRole(e.target.value)} />
              </label>
              <label>
                Company (optional)
                <input className={FIELD} value={company} onChange={(e) => setCompany(e.target.value)} />
              </label>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <label>
              Type
              <select className={FIELD} value={type} onChange={(e) => setType(e.target.value as InterviewType)}>
                <option value="mixed">Mixed</option>
                <option value="behavioural">Behavioural</option>
                <option value="technical">Technical</option>
              </select>
            </label>
            <label>
              Feedback
              <select className={FIELD} value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                <option value="mock">Mock: after each answer</option>
                <option value="final">Final: at the end</option>
              </select>
            </label>
            <label>
              Questions
              <select className={FIELD} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[3, 5, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          {canRunModel() && !chat && (
            <div className="space-y-1">
              <Button className={QUIET} disabled={Boolean(modelStatus) && !modelStatus.includes("still works")} onClick={useModel}>
                Use the in-browser model ({MODEL.size} download)
              </Button>
              <p className="text-muted">Optional. It runs on your computer and words questions and advice more naturally.</p>
            </div>
          )}
          {chat && <Badge tone="good">In-browser model ready</Badge>}
          {modelStatus && (
            <p role="status" className="text-muted">
              {modelStatus}
            </p>
          )}
          <Button disabled={busy} onClick={start}>
            {busy ? "Preparing…" : "Start interview"}
          </Button>
        </Card>
      </div>
    );

  if (stage === "report") {
    const summary = summarise(results);
    return (
      <div className="space-y-4">
        <Card className="space-y-3 text-sm">
          <h2 className="text-base font-semibold">
            Your report: {summary.overall} of 5 <span className="font-normal text-muted">({title})</span>
          </h2>
          <p>
            <span className="font-medium">Strengths:</span> {summary.strengths.join(", ") || "None yet. Keep practising."}
          </p>
          <div>
            <p className="font-medium">Practise next</p>
            <ul className="list-disc pl-5">
              {summary.practise.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <p className="text-muted">Scores come from simple checks on your words. Treat them as a guide, not a verdict.</p>
          <div className="flex gap-2">
            <Button onClick={download}>Download report</Button>
            <Button className={QUIET} onClick={leave}>
              New interview
            </Button>
          </div>
        </Card>
        {done.map((e, i) => (
          <Card key={i} className="space-y-2 text-sm">
            <h3 className="font-medium">
              {i + 1}. {e.question.text} <Badge>{results[i]!.overall}/5</Badge>
            </h3>
            <p className="whitespace-pre-line text-muted">{fullAnswer(e) || "(no answer)"}</p>
            <Feedback result={results[i]!} look={looks[i]} />
          </Card>
        ))}
      </div>
    );
  }

  const listening = stage === "asking" && !speaking && !busy && (mic || answer.length > 0);
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="space-y-2">
        <Avatar mood={speaking ? "speaking" : listening ? "listening" : "idle"} />
        <div className="flex flex-wrap gap-2">
          <Button
            className={QUIET}
            aria-pressed={muted}
            onClick={() => {
              setMuted(!muted);
              if (!muted) stopSpeech.current();
            }}
          >
            {muted ? "Unmute voice" : "Mute voice"}
          </Button>
          {stage === "asking" && (
            <Button className={QUIET} onClick={() => say(prompt, false)} disabled={muted}>
              Repeat question
            </Button>
          )}
          <Button className={QUIET} onClick={leave}>
            Leave
          </Button>
        </div>
        <CameraPanel camera={camera} />
      </div>
      <Card className="space-y-3">
        <p className="text-sm text-muted">
          Question {index + 1} of {questions.length}
          {open && " (follow-up)"}
        </p>
        <p className="font-medium" aria-live="polite">
          {prompt}
        </p>
        {stage === "feedback" ? (
          <>
            <Feedback result={results.at(-1)!} look={looks.at(-1)} />
            <Button onClick={() => next(done.length)}>{done.length < questions.length ? "Next question" : "See report"}</Button>
          </>
        ) : (
          <>
            <textarea className={`${FIELD} min-h-40`} aria-label="Your answer" placeholder="Type your answer…" value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !answer.trim()} onClick={() => submit()}>
                {busy ? "One moment…" : "Send answer"}
              </Button>
              {canListen() && (
                <Button className={QUIET} aria-pressed={mic} onClick={toggleMic} disabled={busy}>
                  {mic ? "Stop microphone" : "Speak instead"}
                </Button>
              )}
              <Button className={QUIET} disabled={busy} onClick={() => submit(true)}>
                Skip
              </Button>
            </div>
            {canListen() && <p className="text-xs text-muted">If you use the microphone, your browser's speech service may send the audio to the browser maker.</p>}
            {micError && (
              <p role="status" className="text-sm text-warn">
                {micError}
              </p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

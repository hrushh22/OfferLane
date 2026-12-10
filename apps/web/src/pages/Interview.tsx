import { useLiveQuery } from "dexie-react-hooks";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Avatar } from "../interview/Avatar";
import { bodyText, type BodySummary } from "../interview/body";
import { CameraPanel } from "../interview/CameraPanel";
import type { CodingResult } from "../interview/coding/CodingRound";
import { CodingFeedback } from "../interview/coding/CodingFeedback";
import { reviewText } from "../interview/coding/review";
import { enterFullscreen, exitFullscreen, Room } from "../interview/Room";
import { download, History } from "../interview/History";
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
const DARK = "border border-white/25 bg-white/10 text-white hover:bg-white/20";
const CodingRound = lazy(() => import("../interview/coding/CodingRound").then((m) => ({ default: m.CodingRound })));

const codingText = (c: CodingResult) => `${c.title} (${c.language}): ${c.passed} of ${c.total} tests passed in ${Math.max(1, Math.round(c.seconds / 60))} min`;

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

  const [stage, setStage] = useState<"setup" | "asking" | "feedback" | "coding" | "report">("setup");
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
  const [partial, setPartial] = useState("");
  const [typing, setTyping] = useState(() => !canListen());
  const [micRound, setMicRound] = useState(0); // restarts the microphone after a pause
  const [spoken, setSpoken] = useState(0);
  const [withCode, setWithCode] = useState(true);
  const [withCamera, setWithCamera] = useState(true);
  const [coding, setCoding] = useState<CodingResult>();
  const stopSpeech = useRef<() => void>(() => {});
  const camera = useCamera();
  const [looks, setLooks] = useState<(BodySummary | undefined)[]>([]);
  const session = useRef({ id: "", at: "" });
  const reportTitle = useRef("");
  const run = useRef(0); // a restart makes replies still on the way stale

  useEffect(
    () => () => {
      run.current++;
      stopSpeech.current();
      exitFullscreen();
    },
    [],
  );

  // Hands-free: the microphone listens whenever it is your turn to answer.
  const yourTurn = stage === "asking" && !speaking && !busy && !typing;
  useEffect(() => {
    if (!yourTurn) return;
    let stale = false;
    let again = 0;
    setMic(true);
    const stop = listen(
      (heard) => !stale && setAnswer((a) => (a ? `${a} ${heard}` : heard)),
      (error) => {
        if (stale) return;
        setMic(false);
        if (error) {
          setMicError(error);
          setTyping(true);
        } else again = window.setTimeout(() => setMicRound((n) => n + 1), 300);
      },
      (text) => !stale && setPartial(text),
    );
    return () => {
      stale = true;
      window.clearTimeout(again);
      stop();
      setMic(false);
      setPartial("");
    };
  }, [yourTurn, micRound]);

  // The camera is only for the spoken questions: it goes off for the coding round and the report, whichever way you got there.
  useEffect(() => {
    if (stage === "coding" || stage === "report") camera.turnOff();
  }, [stage]);

  // Saved after every answer, so ending early or closing the tab loses nothing.
  const report = () => {
    const camera = looks.map((l, i) => (l ? `\nQuestion ${i + 1} on camera: ${bodyText(l)}` : "")).join("");
    const code = coding ? `Coding round: ${codingText(coding)}\n${reviewText(coding.review)}\n\nYour code:\n${coding.code}\n\n` : "";
    return code + reportText(reportTitle.current, done, results) + camera;
  };
  useEffect(() => {
    if (!session.current.id || results.length === 0) return;
    void vault.interviews.put({ ...session.current, title: reportTitle.current, score: summarise(results).overall, text: report() });
  }, [results, coding]);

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
    stopSpeech.current = speak(text, quiet, setSpeaking, setSpoken);
  };
  const silence = () => stopSpeech.current();

  async function start() {
    enterFullscreen();
    session.current = { id: crypto.randomUUID(), at: new Date().toISOString() };
    reportTitle.current = title;
    if (withCamera && !camera.stream) void camera.turnOn();
    setCoding(undefined);
    setMicError("");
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
      if (withCode && type !== "behavioural" && !coding) {
        setStage("coding");
        return;
      }
      finish();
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
    const text = skip ? "" : `${answer} ${partial}`.trim();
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

  function finish() {
    camera.turnOff();
    exitFullscreen();
    setStage("report");
  }

  function leave() {
    run.current++;
    silence();
    camera.turnOff();
    exitFullscreen();
    setBusy(false);
    setStage("setup");
  }

  // Ending early still shows the report for what you answered.
  function end() {
    if (done.length === 0) return leave();
    run.current++;
    silence();
    setBusy(false);
    finish();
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
          {type !== "behavioural" && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={withCode} onChange={(e) => setWithCode(e.target.checked)} /> End with a coding round
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={withCamera} onChange={(e) => setWithCamera(e.target.checked)} /> Turn my camera on (eye contact and posture feedback)
          </label>
          <p className="text-muted">
            The interview opens full screen and you answer out loud, or type. {canListen() && "Your browser's speech service may send the audio to the browser maker."}
          </p>
          {modelStatus && (
            <p role="status" className="text-muted">
              {modelStatus}
            </p>
          )}
          <Button disabled={busy} onClick={start}>
            {busy ? "Preparing…" : "Start interview"}
          </Button>
        </Card>
        <History vault={vault} />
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
          {coding && (
            <div className="space-y-2">
              <p>
                <span className="font-medium">Coding round:</span> {codingText(coding)}
              </p>
              <CodingFeedback review={coding.review} />
            </div>
          )}
          <p className="text-muted">Scores come from simple checks on your words. Treat them as a guide, not a verdict.</p>
          <div className="flex gap-2">
            <Button onClick={() => download(report())}>Download report</Button>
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

  if (stage === "coding")
    return (
      <div className="fixed inset-0 z-50 overflow-auto bg-surface p-3" role="dialog" aria-modal="true" aria-label="Coding round">
        <Suspense fallback={<p className="text-sm text-muted">Opening the coding window…</p>}>
          <CodingRound
            seed={run.current + done.length}
            onDone={(result: CodingResult) => {
              setCoding(result);
              finish();
            }}
            onLeave={finish}
          />
        </Suspense>
      </div>
    );

  const heard = stage === "asking" && !typing ? `${answer} ${partial}`.trim() : "";
  return (
    <Room
      progress={`Question ${index + 1} of ${questions.length}${open ? " (follow-up)" : ""}`}
      speaking={speaking}
      listening={mic}
      caption={prompt}
      spoken={spoken}
      heard={heard}
      camera={camera}
      muted={muted}
      onMute={() => {
        setMuted(!muted);
        if (!muted) stopSpeech.current();
      }}
      onLeave={end}
      panel={stage === "feedback" && <Feedback result={results.at(-1)!} look={looks.at(-1)} />}
    >
      {stage === "feedback" ? (
        <div className="flex justify-center">
          <Button onClick={() => next(done.length)}>{done.length < questions.length ? "Next question" : withCode && type !== "behavioural" ? "Go to the coding round" : "See report"}</Button>
        </div>
      ) : (
        <div className="space-y-2">
          {typing && <textarea className={`${FIELD} min-h-20 text-text`} aria-label="Your answer" placeholder="Type your answer…" value={answer} onChange={(e) => setAnswer(e.target.value)} />}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!typing && (
              <span role="status" className="text-sm text-white/70">
                {mic ? "● Listening" : speaking ? "Interviewer speaking" : ""}
              </span>
            )}
            <Button disabled={busy || !`${answer}${partial}`.trim()} onClick={() => submit()}>
              {busy ? "One moment…" : typing ? "Send answer" : "Done answering"}
            </Button>
            {canListen() && (
              <Button className={DARK} onClick={() => setTyping(!typing)}>
                {typing ? "Speak instead" : "Type instead"}
              </Button>
            )}
            <Button className={DARK} disabled={muted || busy} onClick={() => say(prompt, false)}>
              Repeat question
            </Button>
            <Button className={DARK} disabled={busy} onClick={() => submit(true)}>
              Skip
            </Button>
          </div>
          {micError && <p className="text-center text-sm text-amber-300">{micError}</p>}
        </div>
      )}
    </Room>
  );
}

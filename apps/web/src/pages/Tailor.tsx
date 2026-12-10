import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { runPipeline, type Run } from "../lib/agents/pipeline";
import { applyEmphasis, plan } from "../lib/agents/planner";
import { canRunModel, loadModel, type Chat } from "../lib/ai/llm";
import { readPdf, pdfLines } from "../lib/resume/extract";
import { coverage, includeSource, type Source } from "../lib/tailor/coverage";
import { download, fileName } from "../lib/tailor/download";
import { toDocx } from "../lib/tailor/docx";
import { dates, HEADINGS, toLatex, toText } from "../lib/tailor/layout";
import { fitOnePage, toPdf, type Pdf } from "../lib/tailor/pdf";
import { draftResume, update, type Resume } from "../lib/tailor/plan";
import { readBack, type ReadBack } from "../lib/tailor/readback";
import { unsupported } from "../lib/tailor/verify";
import { checkResume } from "../lib/tailor/check";
import { saveTailored } from "../lib/tracker";
import { getProfile } from "../lib/vault/profile";
import type { Vault } from "../lib/vault/db";

const field = "mt-1 block w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal";

/** A job's Tailor button sends "Title at Company" first, with its link on a line of its own. */
function guessJob(text = "") {
  const [, title = "", company = ""] = text.split("\n")[0].match(/^(.+) at (.+)$/) ?? [];
  return { title, company, url: text.match(/^https?:\/\/\S+$/m)?.[0] ?? "" };
}

/** `start` comes from a job's Tailor button: the resume it matched and what we know about the job. */
export function Tailor({ vault, start: from, read = pdfLines }: { vault: Vault; start?: { laneId?: string; text: string }; read?: (data: ArrayBuffer) => ReturnType<typeof readPdf> }) {
  const data = useLiveQuery(async () => {
    const lanes = await vault.lanes.orderBy("name").toArray();
    const profile = await getProfile(vault);
    return {
      notes: profile.notes,
      profile: (await vault.items.bulkGet(profile.itemIds)).filter((i) => i !== undefined),
      lanes: await Promise.all(
        lanes.map(async (lane) => ({
          lane,
          items: (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined),
          base: await vault.documents.get(lane.baseDocument),
        })),
      ),
    };
  }, [vault]);
  const [chosen, setChosen] = useState(from?.laneId ?? "");
  const [job, setJob] = useState(from?.text ?? "");
  const [resume, setResume] = useState<Resume>();
  const [about, setAbout] = useState("");
  const [instructions, setInstructions] = useState("");
  const [agentRun, setRun] = useState<Run>();
  const [rejected, setRejected] = useState<string[]>([]);
  const [target, setTarget] = useState(() => guessJob(from?.text));
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState<{ pdf: Pdf; check: ReadBack; dropped: number }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) return null;
  const current = data.lanes.find((d) => d.lane.id === chosen) ?? data.lanes[0];
  if (!current) return <Card className="text-sm text-muted">Add a resume first, on the Profile tab.</Card>;
  const facts = current.items.map((i) => `${i.text} ${i.title} ${i.organisation}`);
  const places = { lanes: data.lanes.map((d) => ({ name: d.lane.name, current: d === current, items: d.items })), profile: data.profile, notes: data.notes };
  const found = resume ? coverage(job, resume, places) : undefined;
  const skills = [...current.items, ...data.profile].filter((i) => i.kind === "skill").map((i) => i.text);
  const bullets = resume?.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets)) ?? [];
  const advice = resume ? checkResume(resume, job, current.items.filter((i) => i.kind === "skill").map((i) => i.text)) : [];
  const flagged = bullets.filter((b) => b.include && unsupported(b.text, b.source, facts).length > 0).length;

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setMessage("Working…");
    try {
      await task();
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function finish(draft: Resume, fit: boolean) {
    const done = fit ? await fitOnePage(draft) : { resume: draft, pdf: await toPdf(draft), dropped: 0 };
    const check = readBack(done.resume, await read(done.pdf.bytes.slice().buffer as ArrayBuffer));
    setResume(done.resume);
    setResult({ pdf: done.pdf, check, dropped: done.dropped });
    return done.resume;
  }

  const agents = async (draft: Resume, chat?: Chat) => {
    setRejected([]);
    setRun(await runPipeline({ resume: draft, job, about, instructions, skills, chat, onProgress: (n, of) => setMessage(`Rewriting line ${n + 1} of ${of}…`) }));
  };

  const start = () =>
    run(async () => {
      const draft = applyEmphasis(draftResume(current.lane, current.items, job, current.base), plan(job, about, instructions, skills).emphasise);
      await agents(await finish(draft, true));
    });

  const withModel = (draft: Resume) => run(async () => agents(draft, await loadModel(setMessage)));

  const include = (source: Source) => {
    setResume((r) => r && includeSource(r, source));
    setResult(undefined);
    setSaved(false);
  };

  const edit = (id: string, change: { include?: boolean; text?: string }) => {
    setResume((r) => r && update(r, id, change));
    setResult(undefined); // the file has to be made again
    setSaved(false);
  };

  const file = fileName(current.lane.name);
  const reset = () => {
    setResume(undefined);
    setResult(undefined);
    setRun(undefined);
    setSaved(false);
  };

  return (
    <section aria-label="Tailor" className="space-y-4">
      <Card>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block text-sm font-medium">
            1. Pick the resume to start from
            <select
              className="mt-1 block rounded-lg border border-line bg-bg px-3 py-2 text-sm"
              value={current.lane.id}
              onChange={(e) => {
                setChosen(e.target.value);
                reset();
              }}
            >
              {data.lanes.map((d) => (
                <option key={d.lane.id} value={d.lane.id}>
                  {d.lane.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            2. Paste the job description
            <textarea
              rows={8}
              maxLength={20000}
              value={job}
              onChange={(e) => {
                setJob(e.target.value);
                reset();
              }}
              placeholder="Paste the whole ad here."
              className={field}
            />
          </label>
          <label className="block text-sm font-medium">
            About the company (optional)
            <textarea rows={2} maxLength={5000} value={about} onChange={(e) => (setAbout(e.target.value), reset())} className={field} />
          </label>
          <label className="block text-sm font-medium">
            3. What do you want changed? (optional)
            <textarea
              rows={2}
              maxLength={2000}
              value={instructions}
              onChange={(e) => (setInstructions(e.target.value), reset())}
              placeholder="For example: emphasise testing and Kafka. Keep my wording."
              className={field}
            />
          </label>
          <Button onClick={start} disabled={job.trim().length < 40}>
            4. Tailor this resume
          </Button>
        </fieldset>
        <p className="mt-3 text-xs text-muted">
          Fixed rules reorder your lines, tidy wording and fit one page. A rewrite is used only if you accept it. Nothing leaves your browser.
        </p>
        <p role="status" className="text-sm text-muted">{message}</p>
      </Card>

      {resume && found && (
        <>
          <Card className="space-y-2 text-sm">
            <h2 className="font-medium">Keyword coverage</h2>
            {found.shown.length + found.elsewhere.length + found.missing.length === 0 && <p className="text-muted">No skills I know of were found in this text.</p>}
            {found.shown.length > 0 && <p>Shown on this resume: {found.shown.map((s) => s.skill).join(", ")}.</p>}
            {found.elsewhere.length > 0 && (
              <div>
                <p>Found elsewhere:</p>
                <ul className="space-y-1">
                  {found.elsewhere.map((s) => (
                    <li key={s.skill}>
                      <strong>{s.skill}</strong>, in {s.from}: “{s.line}”{" "}
                      <button type="button" className="underline" disabled={busy} aria-label={`Include the line showing ${s.skill}`} onClick={() => include(s)}>
                        include
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {found.missing.length > 0 && <p>Truly missing: {found.missing.join(", ")}. Nothing of yours shows these, so they are not added.</p>}
          </Card>

          {agentRun && (
            <Card className="space-y-3 text-sm">
              <h2 className="font-medium">AI agents</h2>
              {agentRun.trace.map((step) => (
                <details key={step.agent} open={step.agent !== "Writer"}>
                  <summary className="font-medium">{step.agent}</summary>
                  <ul className="list-disc space-y-1 pl-5 text-muted">
                    {step.lines.map((line, i) => <li key={i}>{line}</li>)}
                  </ul>
                </details>
              ))}
              {agentRun.rewrites.length > 0 && (
                <ul className="space-y-2">
                  {agentRun.rewrites.map((r) => {
                    const accepted = bullets.some((b) => b.id === r.id && b.text === r.text);
                    return (
                      <li key={r.id} className="rounded border border-line p-2">
                        <p className="text-muted">Yours: {r.source}</p>
                        <p>New: {r.text}</p>
                        <p className="space-x-3 text-xs">
                          <button type="button" className="underline" aria-pressed={accepted} disabled={busy} onClick={() => (edit(r.id, { text: r.text }), setRejected((x) => x.filter((id) => id !== r.id)))}>
                            Accept
                          </button>
                          <button type="button" className="underline" aria-pressed={rejected.includes(r.id)} disabled={busy} onClick={() => (edit(r.id, { text: r.source }), setRejected((x) => [...x, r.id]))}>
                            Reject
                          </button>
                          <span className="text-muted">{accepted ? "Accepted" : rejected.includes(r.id) ? "Rejected" : "Not decided: your line is used"}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Button onClick={() => void withModel(resume)} disabled={busy || !canRunModel()}>
                Rewrite with AI in my browser (about 1 GB download)
              </Button>
              <p className="text-xs text-muted">
                {canRunModel() ? "The model runs on this computer and is downloaded once." : "This browser can't run the model; try a recent Chrome or Edge on a computer."} The verifier compares words, skills and numbers, not meaning, so read each line before you accept it.
              </p>
            </Card>
          )}

          <Card className="space-y-3 text-sm">
            <h2 className="font-medium">Your resume for this job</h2>
            {resume.header.length > 0 && <p className="text-muted">{resume.header.join(" · ")}</p>}
            {resume.sections.map((section) => (
              <div key={section.kind} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{HEADINGS[section.kind]}</h3>
                {section.entries.map((entry) => (
                  <div key={[entry.title, entry.organisation, entry.start, entry.end].join("|")} className="space-y-1">
                    {entry.title && (
                      <p className="font-medium">
                        {[entry.title, entry.organisation].filter(Boolean).join(" · ")}{" "}
                        <span className="font-normal text-muted">{dates(entry)}</span>
                      </p>
                    )}
                    <ul className="space-y-1">
                      {entry.bullets.map((b) => {
                        const claims = unsupported(b.text, b.source, facts);
                        return (
                          <li key={b.id}>
                            <div className="flex items-start gap-2">
                              <input type="checkbox" aria-label={`Include: ${b.source}`} checked={b.include} onChange={(e) => edit(b.id, { include: e.target.checked })} className="mt-1.5" />
                              <textarea
                                aria-label={`Wording: ${b.source}`}
                                rows={Math.max(1, Math.ceil(b.text.length / 80))}
                                value={b.text}
                                onChange={(e) => edit(b.id, { text: e.target.value })}
                                className={`w-full resize-y rounded border border-line bg-bg px-2 py-1 ${b.include ? "" : "text-muted line-through"}`}
                              />
                            </div>
                            {b.text !== b.source && (
                              <p className="pl-6 text-xs text-muted">
                                Your resume says: “{b.source}”{" "}
                                <button type="button" className="underline" onClick={() => edit(b.id, { text: b.source })}>
                                  undo
                                </button>
                              </p>
                            )}
                            {claims.length > 0 && <p role="alert" className="pl-6 text-xs">⚠ Not backed by your resume: {claims.join(", ")}</p>}
                            {b.include && advice.filter((f) => f.bullet === b.id).map((f) => <p key={f.rule} className="pl-6 text-xs text-muted">{f.text}</p>)}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </Card>

          {advice.some((f) => !f.bullet) && (
            <Card className="space-y-1 text-sm">
              <h3 className="font-medium">Resume check</h3>
              <ul className="list-disc space-y-1 pl-5">
                {advice.filter((f) => !f.bullet).map((f) => <li key={f.text}>{f.text}</li>)}
              </ul>
              <p className="text-xs text-muted">{advice.filter((f) => f.bullet).length} notes on single lines are shown under them. Fixed rules, run in your browser.</p>
            </Card>
          )}
          <Card className="space-y-2 text-sm">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void run(() => finish(resume, false))} disabled={busy}>
                Check again
              </Button>
              <Button onClick={() => void run(() => finish(resume, true))} disabled={busy}>
                Fit to one page
              </Button>
            </div>
            {!result && <p className="text-muted">You changed the resume. Check it again to download it.</p>}
            {result && (
              <>
                <p>
                  {result.pdf.pages === 1 ? "Fits one page." : `Runs to ${result.pdf.pages} pages.`}
                  {result.dropped > 0 && ` ${result.dropped} less relevant line${result.dropped === 1 ? " was" : "s were"} left out; tick to bring back.`}
                </p>
                <p>
                  Read back from the PDF: {result.check.total - result.check.lost.length} of {result.check.total} pieces of text found
                  {result.check.headings.length > 0 ? `; headings not recognised: ${result.check.headings.join(", ")}` : ""}.
                </p>
                {result.pdf.replaced.length > 0 && <p>The PDF font can't write {result.pdf.replaced.join(" ")}; check those words, or use Word.</p>}
                {flagged > 0 && <p>⚠ {flagged} edited line{flagged === 1 ? " claims" : "s claim"} something your resume doesn't show.</p>}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => download(`${file}.pdf`, result.pdf.bytes as Uint8Array<ArrayBuffer>, "application/pdf")}>PDF</Button>
                  <Button onClick={() => void run(async () => download(`${file}.docx`, await toDocx(resume), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))}>Word</Button>
                  <Button onClick={() => void run(() => navigator.clipboard.writeText(toText(resume)))}>Copy text</Button>
                  <Button onClick={() => download(`${file}.tex`, toLatex(resume), "application/x-tex")}>LaTeX</Button>
                </div>
                <form
                  className="flex flex-wrap items-center gap-2 border-t border-line pt-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await saveTailored(vault, target, current.lane.name, resume);
                      setSaved(true);
                    });
                  }}
                >
                  {(["title", "company", "url"] as const).map((key) => (
                    <input
                      key={key}
                      className="rounded-lg border border-line bg-bg px-3 py-2 text-sm"
                      required={key !== "url"}
                      aria-label={{ title: "Job title", company: "Company", url: "Link" }[key]}
                      placeholder={{ title: "Job title", company: "Company", url: "Link (optional)" }[key]}
                      value={target[key]}
                      onChange={(e) => (setTarget({ ...target, [key]: e.target.value }), setSaved(false))}
                    />
                  ))}
                  <Button type="submit" disabled={busy}>
                    Save to Tracker
                  </Button>
                  {saved && <span>Saved with this version.</span>}
                </form>
              </>
            )}
          </Card>
        </>
      )}
    </section>
  );
}

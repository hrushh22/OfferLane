import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { explain } from "../lib/match/explain";
import { readPdf, pdfLines } from "../lib/resume/extract";
import { findSkills } from "../lib/skills";
import { toDocx } from "../lib/tailor/docx";
import { dates, HEADINGS, toLatex, toText } from "../lib/tailor/layout";
import { fitOnePage, toPdf, type Pdf } from "../lib/tailor/pdf";
import { draftResume, update, type Resume } from "../lib/tailor/plan";
import { readBack, type ReadBack } from "../lib/tailor/readback";
import { unsupported } from "../lib/tailor/verify";
import { checkResume } from "../lib/tailor/check";
import type { Vault } from "../lib/vault/db";

function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

/** `start` comes from a job's Tailor button: the resume it matched and what we know about the job. */
export function Tailor({ vault, start: from, read = pdfLines }: { vault: Vault; start?: { laneId?: string; text: string }; read?: (data: ArrayBuffer) => ReturnType<typeof readPdf> }) {
  const data = useLiveQuery(async () => {
    const lanes = await vault.lanes.orderBy("name").toArray();
    return Promise.all(
      lanes.map(async (lane) => ({
        lane,
        items: (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined),
        base: await vault.documents.get(lane.baseDocument),
      })),
    );
  }, [vault]);
  const [chosen, setChosen] = useState(from?.laneId ?? "");
  const [job, setJob] = useState(from?.text ?? "");
  const [resume, setResume] = useState<Resume>();
  const [asked, setAsked] = useState<string[]>([]);
  const [result, setResult] = useState<{ pdf: Pdf; check: ReadBack; dropped: number }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) return null;
  const current = data.find((d) => d.lane.id === chosen) ?? data[0];
  if (!current) return <Card className="text-sm text-muted">Add a resume first, on the Profile tab.</Card>;
  const facts = current.items.map((i) => `${i.text} ${i.title} ${i.organisation}`);
  const found = resume ? explain(asked, current.lane.id, data) : undefined;
  const bullets = resume?.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets)) ?? [];
  const advice = resume ? checkResume(resume, job, current.items.filter((i) => i.kind === "skill").map((i) => i.text)) : [];
  const flagged = bullets.filter((b) => b.include && unsupported(b.text, b.source, facts).length > 0).length;

  async function run(task: () => Promise<void>) {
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
  }

  const start = () =>
    run(async () => {
      const skills = findSkills(job, current.items.filter((i) => i.kind === "skill").map((i) => i.text));
      setAsked(skills);
      await finish(draftResume(current.lane, current.items, job, current.base), true);
    });

  const edit = (id: string, change: { include?: boolean; text?: string }) => {
    setResume((r) => r && update(r, id, change));
    setResult(undefined); // the file has to be made again
  };

  const file = `${current.lane.name.replace(/[^\w]+/g, "-")}-resume`;
  const reset = () => {
    setResume(undefined);
    setResult(undefined);
  };

  return (
    <section aria-label="Tailor" className="space-y-4">
      <Card className="space-y-3">
        <label className="block text-sm font-medium">
          Resume to start from
          <select
            className="mt-1 block rounded-lg border border-line bg-bg px-3 py-2 text-sm"
            value={current.lane.id}
            onChange={(e) => {
              setChosen(e.target.value);
              reset();
            }}
          >
            {data.map((d) => (
              <option key={d.lane.id} value={d.lane.id}>
                {d.lane.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Job description
          <textarea
            rows={8}
            maxLength={20000}
            value={job}
            onChange={(e) => {
              setJob(e.target.value);
              reset();
            }}
            placeholder="Paste the whole ad here."
            className="mt-1 block w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal"
          />
        </label>
        <Button onClick={start} disabled={busy || job.trim().length < 40}>
          Tailor this resume
        </Button>
        <p className="text-xs text-muted">
          No AI writes anything here. Your own lines are reordered and the least relevant left out to fit one page. Nothing leaves your browser.
        </p>
        <p role="status" className="text-sm text-muted">{message}</p>
      </Card>

      {resume && found && (
        <>
          <Card className="space-y-1 text-sm">
            <h2 className="font-medium">What the ad asks for</h2>
            {asked.length === 0 && <p className="text-muted">No skills I know of were found in this text.</p>}
            {found.evidence.length > 0 && <p>In this lane: {found.evidence.map((e) => e.skill).join(", ")}.</p>}
            {found.elsewhere.map(({ skill, lane }) => (
              <p key={skill}>{skill}: not in this lane, but in your {lane} lane.</p>
            ))}
            {found.absent.length > 0 && <p>Not in any lane: {found.absent.join(", ")}. Add these only if they are true.</p>}
          </Card>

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
                  <Button onClick={() => save(`${file}.pdf`, result.pdf.bytes as Uint8Array<ArrayBuffer>, "application/pdf")}>PDF</Button>
                  <Button onClick={() => void run(async () => save(`${file}.docx`, await toDocx(resume), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))}>Word</Button>
                  <Button onClick={() => void run(() => navigator.clipboard.writeText(toText(resume)))}>Copy text</Button>
                  <Button onClick={() => save(`${file}.tex`, toLatex(resume), "application/x-tex")}>LaTeX</Button>
                </div>
              </>
            )}
          </Card>
        </>
      )}
    </section>
  );
}

import { useLiveQuery } from "dexie-react-hooks";
import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { download, fileName } from "../lib/tailor/download";
import { shrinkToFit } from "../lib/tailor/pdf";
import { STAGES, save, setStage } from "../lib/tracker";
import type { Application, Vault } from "../lib/vault/db";

const field = "rounded-lg border border-line bg-transparent px-3 py-2 text-sm";

export function Tracker({ vault }: { vault: Vault }) {
  const all = useLiveQuery(() => vault.applications.toArray(), [vault]);
  const lanes = useLiveQuery(() => vault.lanes.orderBy("name").toArray(), [vault]);
  const [draft, setDraft] = useState({ title: "", company: "", url: "" });
  const [stage, setStageShown] = useState("");
  const [lane, setLaneShown] = useState<string>();
  const [error, setError] = useState("");
  const used = [...new Set((all ?? []).map((a) => a.lane))].sort();
  const shown = (all ?? []).filter((a) => (!stage || a.stage === stage) && (lane === undefined || a.lane === lane));

  async function pdf(a: Application) {
    setError("");
    try {
      const made = await shrinkToFit(a.tailored!.resume);
      download(`${fileName(`${a.company} ${a.title}`)}.pdf`, made.pdf.bytes as Uint8Array<ArrayBuffer>, "application/pdf");
    } catch {
      setError("Couldn't make the PDF.");
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || !draft.company.trim()) return;
    await save(vault, { id: crypto.randomUUID(), title: draft.title.trim(), company: draft.company.trim(), url: draft.url.trim() });
    setDraft({ title: "", company: "", url: "" });
  }

  const row = (a: Application) => (
    <li key={a.id}>
      <Card className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-medium">
              {/^https?:/i.test(a.url) ? (
                <a href={a.url} target="_blank" rel="noreferrer" className="hover:underline">{a.title}</a>
              ) : (
                a.title
              )}
            </h3>
            <p className="text-sm text-muted">{a.company}{a.appliedAt && ` · applied ${a.appliedAt.slice(0, 10)}`}</p>
          </div>
          <select className={field} aria-label={`Stage of ${a.title} at ${a.company}`} value={a.stage} onChange={(e) => setStage(vault, a.id, e.target.value as Application["stage"])}>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Resume used</span>
          <select className={field} aria-label={`Resume sent to ${a.company}`} value={a.lane} onChange={(e) => vault.applications.update(a.id, { lane: e.target.value })}>
            <option value="">Resume not recorded</option>
            {a.lane && !lanes?.some((l) => l.name === a.lane) && <option value={a.lane}>{a.lane}</option>}
            {lanes?.map((l) => (
              <option key={l.id} value={l.name}>{l.name}</option>
            ))}
          </select>
          <button type="button" className="text-xs text-muted underline" onClick={() => vault.applications.delete(a.id)}>remove</button>
        </div>
        {a.tailored && (
          <p className="flex flex-wrap gap-3 text-sm">
            <span className="text-muted">Tailored version from {a.tailored.at.slice(0, 10)}</span>
            <button type="button" className="underline" aria-label={`Download tailored text for ${a.company}`} onClick={() => download(`${fileName(`${a.company} ${a.title}`)}.txt`, a.tailored!.text, "text/plain")}>
              Text
            </button>
            <button type="button" className="underline" aria-label={`Download tailored PDF for ${a.company}`} onClick={() => void pdf(a)}>
              PDF
            </button>
          </p>
        )}
        <textarea className={`${field} w-full`} rows={2} aria-label={`Notes on ${a.title} at ${a.company}`} placeholder="Notes: contact, referral, next step" defaultValue={a.notes} onBlur={(e) => vault.applications.update(a.id, { notes: e.target.value })} />
      </Card>
    </li>
  );

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-muted">Save a job from the Jobs view, or add one you found elsewhere. Everything stays on this device.</p>
        <form onSubmit={add} className="mt-3 flex flex-wrap gap-2">
          <input className={field} aria-label="Job title" placeholder="Job title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <input className={field} aria-label="Company" placeholder="Company" value={draft.company} onChange={(e) => setDraft({ ...draft, company: e.target.value })} />
          <input className={field} aria-label="Link" placeholder="Link (optional)" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          <Button type="submit">Add</Button>
        </form>
      </Card>
      {(all?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-2">
          <select className={field} aria-label="Filter by stage" value={stage} onChange={(e) => setStageShown(e.target.value)}>
            <option value="">All stages</option>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <select className={field} aria-label="Filter by resume" value={lane === undefined ? "all" : `is:${lane}`} onChange={(e) => setLaneShown(e.target.value === "all" ? undefined : e.target.value.slice(3))}>
            <option value="all">All resumes</option>
            {used.map((name) => (
              <option key={name} value={`is:${name}`}>{name || "Resume not recorded"}</option>
            ))}
          </select>
        </div>
      )}
      {error && <p role="alert" className="text-sm">{error}</p>}
      {(all?.length ?? 0) > 0 && shown.length === 0 && <p className="text-sm text-muted">Nothing matches these filters.</p>}
      {STAGES.map((s) => {
        const here = shown.filter((a) => a.stage === s.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return here.length ? (
          <section key={s.id} className="space-y-2">
            <h2 className="text-sm font-medium uppercase text-muted">{s.label} ({here.length})</h2>
            <ul className="space-y-3">{here.map(row)}</ul>
          </section>
        ) : null;
      })}
    </div>
  );
}

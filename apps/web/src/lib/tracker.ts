import { toText } from "./tailor/layout";
import type { Resume } from "./tailor/plan";
import type { Application, Vault } from "./vault/db";

export const STAGES = [
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "closed", label: "Closed" },
] as const;

/** Adds a job to the tracker. A job already there keeps its stage and notes. */
export async function save(vault: Vault, job: { id: string; title: string; company: string; url: string; lane?: string }, now = new Date()): Promise<void> {
  await vault.transaction("rw", vault.applications, async () => {
    if (await vault.applications.get(job.id)) return;
    await vault.applications.add({ id: job.id, title: job.title, company: job.company, url: job.url, lane: job.lane ?? "", stage: "saved", notes: "", appliedAt: "", updatedAt: now.toISOString() });
  });
}

/** Records that you applied to a job, and with which resume. */
export async function markApplied(vault: Vault, job: { id: string; title: string; company: string; url: string; lane?: string }, now = new Date()): Promise<void> {
  await save(vault, job, now);
  if (job.lane) await vault.applications.update(job.id, { lane: job.lane });
  await setStage(vault, job.id, "applied", now);
}

/** The application date is the first time a job leaves "saved" for a later stage, and is cleared on the way back. */
export async function setStage(vault: Vault, id: string, stage: Application["stage"], now = new Date()): Promise<void> {
  const current = await vault.applications.get(id);
  if (!current) return;
  const appliedAt = stage === "saved" ? "" : current.appliedAt || (stage === "closed" ? "" : now.toISOString());
  await vault.applications.update(id, { stage, appliedAt, updatedAt: now.toISOString() });
}

/**
 * Keeps the resume made for a job with that job. The job is found by its link, or by title and company;
 * a new one starts as "saved", and one already there keeps its stage and notes.
 */
export async function saveTailored(vault: Vault, job: { title: string; company: string; url: string }, lane: string, resume: Resume, now = new Date()): Promise<void> {
  await vault.transaction("rw", vault.applications, async () => {
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const all = await vault.applications.toArray();
    const found = all.find((a) => job.url && a.url === job.url) ?? all.find((a) => same(a.title, job.title) && same(a.company, job.company));
    const id = found?.id ?? crypto.randomUUID();
    if (!found) await save(vault, { ...job, id }, now);
    await vault.applications.update(id, { lane, tailored: { at: now.toISOString(), text: toText(resume), resume }, updatedAt: now.toISOString() });
  });
}

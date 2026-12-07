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

/** The application date is the first time a job leaves "saved" for a later stage, and is cleared on the way back. */
export async function setStage(vault: Vault, id: string, stage: Application["stage"], now = new Date()): Promise<void> {
  const current = await vault.applications.get(id);
  if (!current) return;
  const appliedAt = stage === "saved" ? "" : current.appliedAt || (stage === "closed" ? "" : now.toISOString());
  await vault.applications.update(id, { stage, appliedAt, updatedAt: now.toISOString() });
}

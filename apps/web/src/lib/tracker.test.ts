// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { markApplied, save, saveTailored, setStage } from "./tracker";
import { exportBackup, importBackup } from "./vault/backup";
import { Vault } from "./vault/db";

const job = { id: "greenhouse:acme:1", title: "Data Engineer", company: "Acme", url: "https://example.test/1", lane: "Data" };

describe("tracker", () => {
  it("saves once, dates the application, and survives a backup", async () => {
    const vault = new Vault("tracker");
    await save(vault, job);
    await setStage(vault, job.id, "applied", new Date("2026-01-02T00:00:00Z"));
    await setStage(vault, job.id, "interview", new Date("2026-01-09T00:00:00Z"));
    await save(vault, job);
    expect(await vault.applications.toArray()).toMatchObject([{ stage: "interview", appliedAt: "2026-01-02T00:00:00.000Z", lane: "Data" }]);

    const other = new Vault("tracker-copy");
    await importBackup(other, await exportBackup(vault, "a long passphrase"), "a long passphrase");
    expect(await other.applications.toArray()).toEqual(await vault.applications.toArray());

    await setStage(vault, job.id, "saved");
    expect((await vault.applications.get(job.id))?.appliedAt).toBe("");
  });

  it("records an application with the resume you used, keeping the first date", async () => {
    const vault = new Vault(crypto.randomUUID());
    await save(vault, { ...job, lane: "" });
    await markApplied(vault, { ...job, lane: "ML resume" }, new Date("2026-02-01T00:00:00Z"));
    await markApplied(vault, job, new Date("2026-02-05T00:00:00Z"));
    expect(await vault.applications.get(job.id)).toMatchObject({ stage: "applied", lane: "Data", appliedAt: "2026-02-01T00:00:00.000Z" });
  });

  it("keeps a tailored version with its job, through a backup", async () => {
    const vault = new Vault(crypto.randomUUID());
    const resume = { header: ["Ana"], sections: [{ kind: "skill" as const, entries: [{ title: "", organisation: "", start: "", end: "", bullets: [{ id: "s", source: "Python", text: "Python", score: 1, include: true }] }] }] };
    await save(vault, job);
    await saveTailored(vault, { ...job, url: "" }, "ML resume", resume);
    const kept = await vault.applications.toArray();
    expect(kept).toMatchObject([{ id: job.id, stage: "saved", lane: "ML resume", tailored: { text: "Ana\n\nSKILLS\nPython", resume } }]);

    const other = new Vault(crypto.randomUUID());
    await importBackup(other, await exportBackup(vault, "a long passphrase"), "a long passphrase");
    expect(await other.applications.toArray()).toEqual(kept);
  });
});

// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { save, setStage } from "./tracker";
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
});

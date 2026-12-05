// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { jackResumes } from "../../demo/jack";
import { textLines } from "../resume/extract";
import { exportBackup, importBackup } from "./backup";
import { Vault } from "./db";
import { ingest, laneName } from "./ingest";

let vault: Vault;
beforeEach(() => {
  vault = new Vault(crypto.randomUUID());
});
const loadJack = async () => {
  for (const r of jackResumes) await ingest(vault, r.file, textLines(r.text), r.lane);
};

describe("vault", () => {
  it("loads Jack's nine lanes and merges the facts they share", async () => {
    await loadJack();
    expect(await vault.lanes.count()).toBe(9);
    const git = (await vault.items.where("kind").equals("skill").toArray()).filter((i) => i.text === "Git");
    expect(git).toHaveLength(1);
    expect(git[0].sources).toHaveLength(9);
  });
  it("does not duplicate anything when a resume is added twice", async () => {
    await loadJack();
    const before = await vault.items.toArray();
    await loadJack();
    expect(await vault.items.toArray()).toEqual(before);
    expect(await vault.lanes.count()).toBe(9);
  });
  it("refuses a file with no sections", async () => {
    await expect(ingest(vault, "scan.pdf", [])).rejects.toThrow(/No resume sections/);
  });
  it("names a lane after its file", () => {
    expect(laneName("computer_vision-resume.pdf")).toBe("computer vision");
  });
});

describe("backup", () => {
  it("round-trips, hides the contents and rejects a wrong passphrase", async () => {
    await loadJack();
    const file = await exportBackup(vault, "correct horse");
    expect(file).not.toContain("Rivera");
    const items = await vault.items.toArray();
    const other = new Vault(crypto.randomUUID());
    await expect(importBackup(other, file, "wrong horse!")).rejects.toThrow(/Wrong passphrase/);
    expect(await other.items.count()).toBe(0);
    await importBackup(other, file, "correct horse");
    expect(await other.items.toArray()).toEqual(items);
  }, 20_000);
});

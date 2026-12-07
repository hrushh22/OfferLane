// @vitest-environment node
import { Dexie } from "dexie";
import { describe, expect, it } from "vitest";
import { jackResumes } from "../../demo/jack";
import { textLines } from "../resume/extract";
import { exportBackup, importBackup } from "./backup";
import { Vault } from "./db";
import { deleteLane, ingest } from "./ingest";
import { addToProfile, getProfile, guessContact, removeFromProfile, saveProfile, titlesFrom } from "./profile";

const paper = { kind: "publication" as const, title: "", organisation: "NeurIPS", start: "", end: "", text: "A paper about matching", line: 0 };

describe("profile", () => {
  it("reads contact details and links from the top of a resume", () => {
    const found = guessContact(["Jack Rivera", "jack.rivera@example.com | (555) 010-4477 | github.com/jack-demo | linkedin.com/in/jack-r"]);
    expect(found).toMatchObject({ name: "Jack Rivera", email: "jack.rivera@example.com", phone: "(555) 010-4477", github: "github.com/jack-demo", linkedin: "linkedin.com/in/jack-r" });
  });

  it("fills blank fields from the first resume and never overwrites what you typed", async () => {
    const vault = new Vault(crypto.randomUUID());
    await saveProfile(vault, { email: "mine@example.com" });
    await ingest(vault, jackResumes[0].file, textLines(jackResumes[0].text), jackResumes[0].lane);
    const me = await getProfile(vault);
    expect(me.name).toBe("Jack Rivera");
    expect(me.email).toBe("mine@example.com");
    expect(me.github).toBe("github.com/jack-demo");
  });

  it("aims a resume at the titles it shows, not at its file name", async () => {
    const vault = new Vault(crypto.randomUUID());
    const lane = await ingest(vault, jackResumes[0].file, textLines(jackResumes[0].text), jackResumes[0].lane);
    expect(lane.targetTitles.length).toBeGreaterThan(0);
    expect(lane.targetTitles).not.toContain(jackResumes[0].lane);
    expect(titlesFrom([{ id: "x", kind: "experience", title: "Summer Software Engineering Intern", organisation: "", start: "", end: "", text: "", sources: [], needsReview: false }])).toEqual(["Software Engineering"]);
  });

  it("keeps imported facts when a resume is deleted, and drops them when removed", async () => {
    const vault = new Vault(crypto.randomUUID());
    const lane = await ingest(vault, jackResumes[0].file, textLines(jackResumes[0].text), jackResumes[0].lane);
    expect(await addToProfile(vault, "ORCID", [paper])).toBe(1);
    await deleteLane(vault, lane.id);
    const [id] = (await getProfile(vault)).itemIds;
    expect(await vault.items.get(id)).toBeDefined();
    await removeFromProfile(vault, id);
    expect(await vault.items.get(id)).toBeUndefined();
  });

  it("moves facts imported into a lane to the profile when an older vault opens", async () => {
    const name = crypto.randomUUID();
    const old = new Dexie(name);
    old.version(3).stores({ documents: "name", items: "id, kind", lanes: "id, name", labels: "key, laneId", applications: "id, stage" });
    const source = (document: string) => [{ document, line: 0 }];
    await old.table("items").bulkPut([
      { id: "a", kind: "experience", title: "Data Engineer", organisation: "X", start: "", end: "", text: "Built pipelines", sources: source("cv.pdf"), needsReview: false },
      { id: "b", kind: "project", title: "", organisation: "", start: "", end: "", text: "A GitHub project", sources: source("GitHub"), needsReview: false },
    ]);
    const filters = { locations: [], remote: true, needsSponsorship: false, newGrad: false };
    await old.table("lanes").put({ id: "l", name: "Jo Doe data", baseDocument: "cv.pdf", targetTitles: ["Jo Doe data"], itemIds: ["a", "b"], rules: [], filters });
    old.close();

    const vault = new Vault(name);
    const lane = await vault.lanes.get("l");
    expect(lane?.itemIds).toEqual(["a"]);
    expect(lane?.targetTitles).toEqual(["Data Engineer"]);
    expect((await getProfile(vault)).itemIds).toEqual(["b"]);
  });

  it("is part of the backup", async () => {
    const vault = new Vault(crypto.randomUUID());
    await saveProfile(vault, { name: "Jo Doe", scholar: "scholar.google.com/citations?user=abc", otherLinks: ["https://jo.dev"] });
    const other = new Vault(crypto.randomUUID());
    await importBackup(other, await exportBackup(vault, "a long passphrase"), "a long passphrase");
    expect(await getProfile(other)).toMatchObject({ name: "Jo Doe", scholar: "scholar.google.com/citations?user=abc", otherLinks: ["https://jo.dev"] });
  });
});

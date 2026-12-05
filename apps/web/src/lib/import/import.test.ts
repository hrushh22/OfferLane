// @vitest-environment node
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { search } from "../search/bm25";
import { Vault } from "../vault/db";
import { addToLane, deleteLane, ingest, removeFromLane } from "../vault/ingest";
import { textLines } from "../resume/extract";
import { jackResumes } from "../../demo/jack";
import { fromBibtex } from "./bibtex";
import { fromGithub, githubUser } from "./github";
import { fromLinkedinZip, parseCsv } from "./linkedin";
import { fromOrcid } from "./orcid";

const reply = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), { status });

describe("imports", () => {
  it("reads BibTeX with nested braces", () => {
    const [item] = fromBibtex('@article{x,\n  title={A {GPU} study},\n  author={Doe, Sam and Roe, Ann},\n  journal="J. Tests",\n  year=2024\n}');
    expect(item).toMatchObject({ kind: "publication", title: "A GPU study", organisation: "J. Tests", end: "2024", text: "A GPU study. Doe, Sam; Roe, Ann. J. Tests. 2024" });
  });
  it("takes only own, described GitHub repositories", async () => {
    const base = { name: "a", description: "Does a thing", language: "Go", fork: false, archived: false, stargazers_count: 1, created_at: "2024-01-02T00:00:00Z", pushed_at: "2025-03-04T00:00:00Z" };
    const items = await fromGithub("https://github.com/sam/repo", reply([base, { ...base, name: "b", fork: true }, { ...base, name: "c", description: null }]));
    expect(items.map((i) => [i.title, i.start, i.end, i.text])).toEqual([["a", "2024-01", "2025-03", "Does a thing Written mainly in Go."]]);
    expect(githubUser("@sam")).toBe("sam");
    await expect(fromGithub("not a user!", reply([]))).rejects.toThrow(/user name/);
  });
  it("reads ORCID works", async () => {
    const record = { group: [{ "work-summary": [{ title: { title: { value: "Paper" } }, "journal-title": null, "publication-date": { year: { value: "2023" } } }] }] };
    expect(await fromOrcid("0000-0001-2345-678X", reply(record))).toMatchObject([{ title: "Paper", end: "2023" }]);
  });
  it("reads a LinkedIn export zip with quoted CSV", async () => {
    expect(parseCsv('a,b\n"x, ""y""\nz",2\n')).toEqual([{ a: 'x, "y"\nz', b: "2" }]);
    const zip = new JSZip().file("Positions.csv", 'Company Name,Title,Description,Started On,Finished On\nAcme,Engineer,"Built, tested",Jan 2023,\n').file("Skills.csv", "Name\nRust\n");
    expect(await fromLinkedinZip(await zip.generateAsync({ type: "arraybuffer" }))).toMatchObject([
      { kind: "experience", organisation: "Acme", start: "2023-01", end: "present", text: "Built, tested" },
      { kind: "skill", text: "Rust" },
    ]);
  });
});

describe("vault search and additions", () => {
  it("adds imported facts to a lane once, and finds them with their source", async () => {
    const vault = new Vault(crypto.randomUUID());
    const r = jackResumes[3];
    const lane = await ingest(vault, r.file, textLines(r.text), r.lane);
    const drafts = fromBibtex("@misc{k, title={Queue latency in practice}, year={2025}}");
    expect(await addToLane(vault, lane.id, "BibTeX", drafts)).toBe(1);
    expect(await addToLane(vault, lane.id, "BibTeX", drafts)).toBe(0);
    const results = search(await vault.items.toArray(), "p95 latency");
    expect(results[0].item.text).toMatch(/p95 API latency/);
    expect(results[0].item.sources[0].document).toBe(r.file);
    expect(results.map((x) => x.item.title)).toContain("Queue latency in practice");
    expect(search(results.map((x) => x.item), "kubernetes")).toEqual([]);
  });
  it("removes facts and lanes without touching what another lane uses", async () => {
    const vault = new Vault(crypto.randomUUID());
    const [a, b] = await Promise.all(jackResumes.slice(0, 2).map((r) => ingest(vault, r.file, textLines(r.text), r.lane)));
    const shared = a.itemIds.filter((id) => b.itemIds.includes(id));
    await removeFromLane(vault, a.id, shared[0]);
    expect(await vault.items.get(shared[0])).toBeDefined();
    await deleteLane(vault, a.id);
    expect((await vault.items.toCollection().primaryKeys()).sort()).toEqual([...b.itemIds].sort());
    await deleteLane(vault, b.id);
    expect(await vault.items.count()).toBe(0);
    expect(await vault.documents.count()).toBe(0);
  });
});

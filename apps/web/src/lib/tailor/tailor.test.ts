// @vitest-environment node
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterEach, describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import { jackResumes } from "../../demo/jack";
import { findSkills, SKILLS } from "../skills";
import { readPdf, textLines } from "../resume/extract";
import { Vault } from "../vault/db";
import { ingest } from "../vault/ingest";
import { toLatex, toText } from "./layout";
import { fitOnePage, toPdf } from "./pdf";
import { draftResume, update } from "./plan";
import { readBack } from "./readback";
import { unsupported } from "./verify";

const vaults: Vault[] = [];
afterEach(async () => {
  for (const v of vaults.splice(0)) await v.delete();
});

async function lane(text: string) {
  const vault = new Vault(`tailor-${Math.random()}`);
  vaults.push(vault);
  const made = await ingest(vault, "me.txt", textLines(text), "Software");
  return { lane: made, items: (await vault.items.bulkGet(made.itemIds)).filter((i) => i !== undefined), base: await vault.documents.get("me.txt") };
}

const RESUME = `Ana Zoë Pérez
ana@example.com | Austin, TX
Experience
Software Engineer | Acme | Jun 2022 - Present
• Organised the team offsite.
• Cut Kafka consumer lag by 40% with Python workers.
Intern | Beta Labs | 2021
• Wrote reports.
Projects
Weather App
• Built a React page.
Stream Monitor
• Watched Kafka topics with Python.
Skills
React, Python, Kafka`;
const AD = "We need a backend engineer who knows Python and Kafka well, running streaming systems.";

describe("drafting", () => {
  it("reorders matching lines and projects, keeping jobs, titles and wording", async () => {
    const mine = await lane(RESUME);
    const resume = draftResume(mine.lane, mine.items, AD, mine.base);
    expect(resume.header).toEqual(["Ana Zoë Pérez", "ana@example.com | Austin, TX"]);
    const [work, projects, skills] = resume.sections;
    expect(work.entries.map((e) => [e.title, e.organisation])).toEqual([["Software Engineer", "Acme"], ["Intern", "Beta Labs"]]);
    expect(work.entries[0].bullets[0].text).toBe("Cut Kafka consumer lag by 40% with Python workers.");
    expect(projects.entries[0].title).toBe("Stream Monitor");
    expect(skills.entries[0].bullets.at(-1)?.text).toBe("React");
    const original = new Set(mine.items.map((i) => i.text));
    for (const b of resume.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets))) expect(original.has(b.text)).toBe(true);
  });

  it("fits one page by leaving out the weakest lines, and reads the PDF back", async () => {
    const filler = Array.from({ length: 80 }, (_, i) => `• Filed routine paperwork batch number ${i}.`).join("\n");
    const mine = await lane(RESUME.replace("• Organised the team offsite.", filler));
    const done = await fitOnePage(draftResume(mine.lane, mine.items, AD, mine.base));
    expect(done.pdf.pages).toBe(1);
    expect(done.dropped).toBeGreaterThan(0);
    const text = toText(done.resume);
    expect(text).toContain("Cut Kafka consumer lag");
    expect(text).toContain("Intern | Beta Labs | 2021\n• Wrote reports.");
    const check = readBack(done.resume, await readPdf(pdfjs, done.pdf.bytes.slice()));
    expect(check).toMatchObject({ lost: [], headings: [] });
  }, 30_000);

  it("passes read-back for all of the demo person's resumes", async () => {
    for (const r of jackResumes) {
      const mine = await lane(r.text);
      const done = await fitOnePage(draftResume(mine.lane, mine.items, AD, mine.base));
      expect(done.pdf.pages).toBe(1);
      expect(readBack(done.resume, await readPdf(pdfjs, done.pdf.bytes.slice())).lost).toEqual([]);
    }
  });

  it("says which characters the PDF font replaced, and escapes LaTeX", async () => {
    const mine = await lane(RESUME);
    let resume = draftResume(mine.lane, mine.items, AD, mine.base);
    const first = resume.sections[0].entries[0].bullets[0];
    resume = update(resume, first.id, { text: "Saved 40% on R&D → Łódź_1" });
    expect((await toPdf(resume)).replaced).toContain("Ł");
    expect(toLatex(resume)).toContain("40\\% on R\\&D");
    expect(toLatex(resume)).toContain("\\_1");
  });
});

describe("checking edits", () => {
  const source = "Cut Kafka consumer lag by 40% with Python workers.";
  const facts = [source, "React"];
  it("accepts rewording that adds no claims", () => {
    expect(unsupported("Reduced lag on Kafka consumers by 40% using Python and React.", source, facts)).toEqual([]);
  });
  it("flags new numbers, skills and names", () => {
    expect(unsupported("Cut Kafka lag by 60% with Python on Kubernetes at Google.", source, facts)).toEqual(["60", "Kubernetes", "Google"]);
  });
});

it("uses the same skill list as the crawler", () => {
  const python = readFileSync(new URL("../../../../../crawler/feed/enrich.py", import.meta.url), "utf8");
  const block = python.slice(python.indexOf("SKILLS = ("), python.indexOf("# fmt: skip"));
  expect([...block.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual(SKILLS);
  expect(findSkills("We go fast with C++ and ROS.")).toEqual(["C++", "ROS"]);
});

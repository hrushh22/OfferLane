import type { Lane, VaultItem } from "@offerlane/schema";
import { findSkills, mentionsSkill } from "../skills";
import { bm25, tokens } from "../search/bm25";
import { sectionOf, type Draft } from "../resume/parse";
import type { ResumeDocument } from "../vault/db";
import { itemId } from "../vault/ingest";

export type Kind = VaultItem["kind"];

export interface Bullet {
  id: string;
  source: string; // the wording in your vault
  text: string; // what goes on the page; yours to edit
  score: number;
  include: boolean;
}

export interface Entry {
  title: string;
  organisation: string;
  start: string;
  end: string;
  bullets: Bullet[];
}

export interface Section {
  kind: Kind;
  entries: Entry[];
}

export interface Resume {
  header: string[]; // name and contact lines, exactly as in the lane's resume
  sections: Section[];
}

type Fact = Pick<Draft, "kind" | "title" | "organisation" | "start" | "end" | "text"> & { id: string };

/** The lane's facts, laid out the way its own resume has them, with anything imported afterwards at the end. */
function laneFacts(lane: Lane, items: VaultItem[], base?: ResumeDocument): Fact[] {
  const kept = new Map(items.map((i) => [i.id, i]));
  const facts: Fact[] = [];
  for (const draft of base?.parsed ?? []) {
    const id = itemId(draft);
    if (kept.delete(id)) facts.push({ ...draft, id });
  }
  const order = new Map(lane.itemIds.map((id, i) => [id, i]));
  return [...facts, ...[...kept.values()].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))];
}

const headed = (kind: Kind) => kind === "experience" || kind === "project" || kind === "education";

/** An entry with no bullets is stored as a fact that only repeats its heading. */
const repeatsHeading = (f: Fact) => headed(f.kind) && f.text === [f.title, f.organisation].filter(Boolean).join(", ");

/**
 * A first draft for one job, made only by choosing and ordering what is already in the lane. Wording, job titles,
 * employers and dates are never changed, and jobs keep their order. Bullets and projects move up when they match.
 */
export function draftResume(lane: Lane, items: VaultItem[], job: string, base?: ResumeDocument): Resume {
  const facts = laneFacts(lane, items, base);
  const asked = findSkills(job, items.filter((i) => i.kind === "skill").map((i) => i.text));
  const { scores, full } = bm25(facts.map((f) => tokens(`${f.text} ${f.title}`)), job);
  const scored = facts.map((f, i) => ({
    fact: f,
    score: asked.filter((s) => mentionsSkill(f.text, s)).length + (full ? scores[i] / full : 0),
  }));

  const sections: Section[] = [];
  for (const { fact, score } of scored) {
    let section = sections.find((s) => s.kind === fact.kind);
    if (!section) sections.push((section = { kind: fact.kind, entries: [] }));
    const key = headed(fact.kind) ? [fact.title, fact.organisation, fact.start, fact.end] : ["", "", "", ""];
    let entry = section.entries.find((e) => [e.title, e.organisation, e.start, e.end].join("|") === key.join("|"));
    if (!entry) {
      const [title, organisation, start, end] = key;
      section.entries.push((entry = { title, organisation, start, end, bullets: [] }));
    }
    if (!repeatsHeading(fact)) entry.bullets.push({ id: fact.id, source: fact.text, text: fact.text, score, include: true });
  }

  const best = (e: Entry) => Math.max(0, ...e.bullets.map((b) => b.score));
  for (const section of sections) {
    if (section.kind === "experience" || section.kind === "project" || section.kind === "skill")
      for (const entry of section.entries) entry.bullets.sort((a, b) => b.score - a.score);
    if (section.kind === "project") section.entries.sort((a, b) => best(b) - best(a));
  }

  const lines = base?.lines ?? [];
  const first = lines.findIndex((l) => sectionOf(l));
  return { header: lines.slice(0, Math.max(0, first)).map((l) => l.trim()).filter(Boolean), sections };
}

/** Leaves out the least relevant line that can go: never a job, and never a job's last bullet. Undefined if none can. */
export function dropWeakest(resume: Resume): Resume | undefined {
  let weakest: Bullet | undefined;
  for (const section of resume.sections) {
    if (section.kind === "education" || section.kind === "skill") continue;
    for (const entry of section.entries) {
      const shown = entry.bullets.filter((b) => b.include);
      if (section.kind === "experience" && shown.length <= 1) continue;
      for (const bullet of shown) if (!weakest || bullet.score <= weakest.score) weakest = bullet;
    }
  }
  return weakest && update(resume, weakest.id, { include: false });
}

export function update(resume: Resume, id: string, change: Partial<Bullet>): Resume {
  return {
    ...resume,
    sections: resume.sections.map((s) => ({
      ...s,
      entries: s.entries.map((e) => ({ ...e, bullets: e.bullets.map((b) => (b.id === id ? { ...b, ...change } : b)) })),
    })),
  };
}

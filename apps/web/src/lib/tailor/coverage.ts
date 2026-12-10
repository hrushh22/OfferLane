import type { VaultItem } from "@offerlane/schema";
import { findSkills, mentionsSkill } from "../skills";
import type { Bullet, Entry, Kind, Resume } from "./plan";

/** A line you have somewhere, but not on this page. */
export interface Source {
  from: string; // where it lives, in words
  line: string;
  bullet?: string; // already in the draft, only left out
  item?: VaultItem;
}

export interface Coverage {
  shown: { skill: string; line: string }[];
  elsewhere: ({ skill: string } & Source)[];
  missing: string[]; // nowhere in your facts: never added for you
}

export interface Places {
  lanes: { name: string; current: boolean; items: VaultItem[] }[];
  profile: VaultItem[];
  notes: string;
}

const entries = (r: Resume) => r.sections.flatMap((s) => s.entries);

/** Which of the job's skills the page shows, which you can back from elsewhere, and which you can't. */
export function coverage(job: string, resume: Resume, places: Places): Coverage {
  const all = [...places.lanes.flatMap((l) => l.items), ...places.profile];
  const asked = findSkills(job, all.filter((i) => i.kind === "skill").map((i) => i.text));
  const bullets = entries(resume).flatMap((e) => e.bullets);
  const onPage = [
    ...bullets.filter((b) => b.include).map((b) => b.text),
    ...entries(resume).filter((e) => e.title).map((e) => `${e.title}, ${e.organisation}`),
    ...resume.header,
  ];
  const sources: Source[] = [
    ...bullets.filter((b) => !b.include).map((b) => ({ from: "this resume (left out)", line: b.source, bullet: b.id })),
    ...[...places.lanes].sort((a, b) => Number(b.current) - Number(a.current)).flatMap((l) => l.items.map((item) => ({ from: l.current ? "this resume" : `your ${l.name} resume`, line: item.text, item }))),
    ...places.profile.map((item) => ({ from: "your profile", line: item.text, item })),
    ...places.notes.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line) => ({ from: "your profile notes", line })),
  ];
  const result: Coverage = { shown: [], elsewhere: [], missing: [] };
  for (const skill of asked) {
    const line = onPage.find((t) => mentionsSkill(t, skill));
    if (line) {
      result.shown.push({ skill, line });
      continue;
    }
    const found = sources.find((s) => mentionsSkill(s.item ? `${s.line} ${s.item.title}` : s.line, skill));
    if (found) result.elsewhere.push({ skill, ...found });
    else result.missing.push(skill);
  }
  return result;
}

/** Puts a line you chose on the page, in your own wording, under its own job or project. */
export function includeSource(resume: Resume, source: Source): Resume {
  if (source.bullet) {
    const id = source.bullet;
    return { ...resume, sections: resume.sections.map((s) => ({ ...s, entries: s.entries.map((e) => ({ ...e, bullets: e.bullets.map((b) => (b.id === id ? { ...b, include: true, score: 100 } : b)) })) })) };
  }
  const item = source.item;
  const kind: Kind = item?.kind ?? "other";
  const headed = kind === "experience" || kind === "project" || kind === "education";
  const head = headed && item ? { title: item.title, organisation: item.organisation, start: item.start, end: item.end } : { title: "", organisation: "", start: "", end: "" };
  const id = item?.id ?? `note:${source.line}`;
  const bullet: Bullet = { id, source: source.line, text: source.line, score: 100, include: true };
  const matches = (e: Entry) => e.title === head.title && e.organisation === head.organisation && e.start === head.start && e.end === head.end;

  const sections = resume.sections.some((s) => s.kind === kind) ? resume.sections : [...resume.sections, { kind, entries: [] }];
  return {
    ...resume,
    sections: sections.map((s) => {
      if (s.kind !== kind || s.entries.some((e) => e.bullets.some((b) => b.id === id))) return s;
      const at = s.entries.findIndex(matches);
      if (at < 0) return { ...s, entries: [...s.entries, { ...head, bullets: [bullet] }] };
      return { ...s, entries: s.entries.map((e, i) => (i === at ? { ...e, bullets: [...e.bullets, bullet] } : e)) };
    }),
  };
}

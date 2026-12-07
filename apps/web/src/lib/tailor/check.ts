import { findSkills, mentionsSkill } from "../skills";
import type { Bullet, Resume } from "./plan";

export interface Finding {
  rule: string;
  bullet?: string; // id of the line it is about, if any
  text: string;
}

const WEAK_START = /^(responsible for|worked on|helped|assisted|participated in|involved in|duties included|tasked with)\b/i;
const FIRST_PERSON = /\b(I|me|my|we|our)\b/;
const FILLER = /\b(various|etc\.?|team player|hard-?working|detail-oriented|go-getter|synergy|results-driven)\b/i;
const NUMBER = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|double|half)\b/i;
const VERB = /^[A-Z][a-z]+(ed|t)\b|^(Built|Led|Ran|Won|Made|Wrote|Drove|Grew|Cut|Set|Kept|Took|Shipped|Rebuilt|Taught|Brought|Sold|Spoke|Found|Began|Became)\b/;

const included = (r: Resume) => r.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets.filter((b) => b.include).map((b) => ({ b, kind: s.kind, end: e.end }))));

/**
 * Fixed rules over the lines that will be printed, plus the job's own skills: no model, nothing leaves the browser,
 * and the same resume always gets the same advice. Each finding says what to look at, not what to write.
 */
export function checkResume(resume: Resume, job: string, skills: string[] = []): Finding[] {
  const found: Finding[] = [];
  const header = resume.header.join(" ");
  if (!/[\w.+-]+@[\w-]+\.[\w.]+/.test(header)) found.push({ rule: "contact", text: "No email address at the top." });
  if (!/\+?\d[\d\s().-]{8,}\d/.test(header)) found.push({ rule: "contact", text: "No phone number at the top." });
  if (!/linkedin\.com|github\.com|https?:\/\/|\b[\w-]+\.(dev|io|me|com)\b/i.test(header)) found.push({ rule: "contact", text: "No LinkedIn, GitHub or portfolio link at the top." });

  const lines = included(resume).filter(({ kind }) => kind === "experience" || kind === "project");
  const starts = new Map<string, Bullet[]>();
  for (const { b, end } of lines) {
    const t = b.text.trim();
    const first = t.split(/\s+/)[0]?.replace(/\W/g, "").toLowerCase() ?? "";
    starts.set(first, [...(starts.get(first) ?? []), b]);
    if (WEAK_START.test(t)) found.push({ rule: "verb", bullet: b.id, text: `Starts with "${t.match(WEAK_START)![0]}": lead with what you did.` });
    else if (!VERB.test(t)) found.push({ rule: "verb", bullet: b.id, text: "Doesn't start with an action verb." });
    else if (end && /^[A-Z][a-z]+s\b/.test(t) && !/ss\b/.test(t.split(" ")[0])) found.push({ rule: "tense", bullet: b.id, text: "Present tense for a role that has ended." });
    if (FIRST_PERSON.test(t)) found.push({ rule: "voice", bullet: b.id, text: "Uses I, my or we; resumes leave the person out." });
    if (FILLER.test(t)) found.push({ rule: "filler", bullet: b.id, text: `"${t.match(FILLER)![0]}" says little; name the specific thing.` });
    if (!NUMBER.test(t)) found.push({ rule: "result", bullet: b.id, text: "No number: a size, a count, a time or a change would show the result." });
    if (t.length > 220) found.push({ rule: "length", bullet: b.id, text: `${t.length} characters: likely three lines; aim for one or two.` });
    else if (t.length < 40) found.push({ rule: "length", bullet: b.id, text: "Very short: say what changed because of it." });
  }
  for (const [word, list] of starts) if (word && list.length > 2) found.push({ rule: "variety", text: `${list.length} lines start with "${word}".` });

  for (const section of resume.sections)
    if (section.kind === "experience" || section.kind === "education")
      for (const e of section.entries)
        if (e.title && !e.start && !e.end) found.push({ rule: "dates", text: `No dates for ${[e.title, e.organisation].filter(Boolean).join(", ")}.` });

  // Skills the job asks for that are nowhere on the page: true gaps unless you have them and left them out.
  const page = [...resume.header, ...included(resume).map(({ b }) => b.text), ...resume.sections.flatMap((s) => s.entries.map((e) => `${e.title} ${e.organisation}`))].join(" ");
  const missing = findSkills(job, skills).filter((s) => !mentionsSkill(page, s));
  if (missing.length) found.push({ rule: "keywords", text: `The ad asks for ${missing.join(", ")}, which the page doesn't mention. Add only what you have.` });
  return found;
}

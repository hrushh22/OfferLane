import { findSkills, mentionsSkill } from "../skills";
import type { Entry, Resume } from "../tailor/plan";

export interface Plan {
  keywords: string[]; // skills the job names
  emphasise: string[]; // what you asked to bring forward, plus what the company text names
  rewrite: boolean;
  instructions: string;
}

const ASK = /\b(?:emphasi[sz]e|focus(?:ing)? on|highlight|priori[ti]{2}[sz]e|lead with|show more(?: of)?)\s+([^.;\n]+)/gi;
const KEEP = /\b(?:(?:do not|don't|dont|never) (?:re-?write|re-?word|change (?:the |my )?(?:wording|words|bullets|lines))|keep (?:the |my )?(?:wording|words)|reorder only|only reorder)\b/i;

/** Reads the job and your instructions with fixed rules. The job text is only searched, never obeyed. */
export function plan(job: string, about: string, instructions: string, skills: string[] = []): Plan {
  const asked = [...instructions.matchAll(ASK)]
    .flatMap((m) => m[1].split(/,|\band\b|&|\//i))
    .map((t) => t.replace(/^\s*(?:my|the|more|on)\s+/i, "").replace(/\s+(?:work|experience|skills?|projects?)\s*$/i, "").trim())
    .filter((t) => t.length > 1 && t.length < 40);
  const keywords = findSkills(job, skills);
  const emphasise = [...asked, ...findSkills(about, skills)];
  return {
    keywords,
    emphasise: emphasise.filter((t, i) => emphasise.findIndex((u) => u.toLowerCase() === t.toLowerCase()) === i),
    rewrite: !KEEP.test(instructions),
    instructions: instructions.trim(),
  };
}

const matches = (text: string, term: string) => mentionsSkill(text, term) || text.toLowerCase().includes(term.toLowerCase());

/** Moves the lines that show what you want emphasised up. Jobs keep their order. */
export function applyEmphasis(resume: Resume, terms: string[]): Resume {
  if (terms.length === 0) return resume;
  const best = (e: Entry) => Math.max(0, ...e.bullets.map((b) => b.score));
  return {
    ...resume,
    sections: resume.sections.map((s) => {
      if (s.kind !== "experience" && s.kind !== "project" && s.kind !== "skill") return s;
      const entries = s.entries.map((e) => ({
        ...e,
        bullets: e.bullets.map((b) => ({ ...b, score: b.score + 2 * terms.filter((t) => matches(b.source, t)).length })).sort((a, b) => b.score - a.score),
      }));
      if (s.kind === "project") entries.sort((a, b) => best(b) - best(a));
      return { ...s, entries };
    }),
  };
}

import type { Chat } from "../ai/llm";
import type { Resume } from "../tailor/plan";
import { plan, type Plan } from "./planner";
import { verify } from "./verifier";
import { modelRewrite, tidy } from "./writer";

export interface Rewrite {
  id: string; // the line's id in the draft
  source: string;
  text: string; // passed the verifier; applied only if you accept it
}

export interface Step {
  agent: "Planner" | "Writer" | "Verifier";
  lines: string[];
}

export interface Run {
  plan: Plan;
  rewrites: Rewrite[];
  trace: Step[];
}

export interface Request {
  resume: Resume;
  job: string;
  about: string;
  instructions: string;
  skills?: string[];
  chat?: Chat; // without one, the writer uses fixed rules
  onProgress?: (done: number, total: number) => void;
}

const REWRITABLE = ["summary", "experience", "project", "other"];
const MOST = 24; // lines sent to the model, to keep a run short

export async function runPipeline({ resume, job, about, instructions, skills = [], chat, onProgress }: Request): Promise<Run> {
  const made = plan(job, about, instructions, skills);
  const planner = [
    `Skills the job names: ${made.keywords.join(", ") || "none found"}.`,
    made.emphasise.length ? `Bring forward: ${made.emphasise.join(", ")}.` : "Nothing extra to bring forward.",
    made.rewrite ? "Propose rewrites line by line." : "You asked to keep the wording, so nothing is rewritten.",
  ];
  if (made.instructions && !chat) planner.push('Rules only act on "emphasise / focus on …" and "keep my wording"; other instructions need the AI option.');

  const lines = made.rewrite
    ? resume.sections
        .filter((s) => REWRITABLE.includes(s.kind))
        .flatMap((s) => s.entries.flatMap((e) => e.bullets.filter((b) => b.include)))
        .slice(0, chat ? MOST : undefined)
    : [];
  const writer: string[] = [];
  const verifier: string[] = [];
  const rewrites: Rewrite[] = [];
  let proposed = 0;
  for (const [i, line] of lines.entries()) {
    onProgress?.(i, lines.length);
    let text: string;
    try {
      text = chat ? await modelRewrite(chat, line.source, made, job, about) : tidy(line.source);
    } catch {
      writer.push(`No answer for “${line.source}”; kept.`);
      continue;
    }
    if (!text || text === line.source) continue;
    proposed += 1;
    writer.push(`“${line.source}” → “${text}”`);
    const reasons = verify(text, line.source);
    if (reasons.length) verifier.push(`Rejected “${text}” (${reasons.join("; ")}). Your line is kept.`);
    else rewrites.push({ id: line.id, source: line.source, text });
  }
  writer.unshift(`${chat ? "In-browser model" : "Fixed rules"}: ${proposed} change${proposed === 1 ? "" : "s"} proposed over ${lines.length} line${lines.length === 1 ? "" : "s"}.`);
  verifier.unshift(`${rewrites.length} passed, ${proposed - rewrites.length} rejected.`);
  return {
    plan: made,
    rewrites,
    trace: [
      { agent: "Planner", lines: planner },
      { agent: "Writer", lines: writer },
      { agent: "Verifier", lines: verifier },
    ],
  };
}

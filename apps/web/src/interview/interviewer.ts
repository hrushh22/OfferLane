/**
 * The interviewer agent: plans questions from the resume and the role, and asks one follow-up when an
 * answer is thin. It knows nothing about how answers are scored and must not import the evaluator.
 */
import type { VaultItem } from "@offerlane/schema";
import type { Chat } from "../lib/ai/llm";
import { findSkills } from "../lib/skills";
import type { InterviewType, Kind, Question } from "./types";

export interface Brief {
  items: VaultItem[];
  role: string;
  company: string;
  notes?: string; // anything saved about the job
  type: InterviewType;
  count: number;
}

const short = (text: string, words = 14) => {
  const parts = text.trim().replace(/[.;:]+$/, "").split(/\s+/);
  return parts.length > words ? `${parts.slice(0, words).join(" ")}...` : parts.join(" ");
};

function unique<T>(list: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const k = key(item).toLowerCase();
    return !seen.has(k) && seen.add(k);
  });
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function skillsFor({ items, role, notes = "" }: Pick<Brief, "items" | "role" | "notes">): string[] {
  const own = items.filter((i) => i.kind === "skill").flatMap((i) => i.text.replace(/^[^:]{0,30}:/, "").split(/[,;|•]/)).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 30);
  const all = unique([...own, ...findSkills(items.map((i) => i.text).join("\n"))], (s) => s);
  const wanted = new Set(findSkills(`${role}\n${notes}`, all).map((s) => s.toLowerCase()));
  // Skills the job names come first.
  return [...all.filter((s) => wanted.has(s.toLowerCase())), ...all.filter((s) => !wanted.has(s.toLowerCase()))];
}

export function planQuestions(brief: Brief, random: () => number = Math.random): Question[] {
  const role = brief.role.trim() || "this role";
  const at = brief.company.trim() ? ` at ${brief.company.trim()}` : "";
  const projects = shuffle(unique(brief.items.filter((i) => i.kind === "project"), (i) => i.title || i.text), random);
  const work = shuffle(unique(brief.items.filter((i) => i.kind === "experience"), (i) => `${i.title}|${i.organisation}|${i.text}`), random);
  const skills = skillsFor(brief);
  const q = (kind: Kind, topic: string, text: string): Question => ({ kind, topic, text });
  const where = (i: VaultItem) => i.organisation || i.title || "your last role";
  const named = (i: VaultItem) => i.title || short(i.text, 6);

  const behavioural = [
    ...(work[0] ? [q("behavioural", where(work[0]), `Your resume says, about your time at ${where(work[0])}: "${short(work[0].text)}". What was the problem, what did you do yourself, and how did it turn out?`)] : []),
    ...(work[1] ? [q("behavioural", where(work[1]), `Tell me about the hardest moment you had at ${where(work[1])} and how you handled it.`)] : []),
    ...shuffle(
      [
        q("behavioural", "teamwork", "Tell me about a time you disagreed with a teammate. What did you do?"),
        q("behavioural", "failure", "Describe something that went wrong that you were responsible for. What did you change afterwards?"),
        q("behavioural", "deadline", "Tell me about a time you had to deliver under a tight deadline. What did you cut, and why?"),
        q("behavioural", "learning", "Tell me about a time you had to learn something new quickly to get a job done."),
        q("behavioural", "ambiguity", "Describe a time the requirements were unclear. How did you decide what to build?"),
        q("behavioural", "leadership", "Tell me about a time you moved a piece of work forward without being asked."),
      ],
      random,
    ),
  ];

  const technical = [
    ...projects.slice(0, 3).map((p, n) =>
      q("technical", named(p), n % 2 === 0 ? `Walk me through your project ${named(p)}. How was it designed, and which decision would you defend?` : `In ${named(p)}, what was the hardest technical problem, and how did you check your solution worked?`),
    ),
    ...skills.slice(0, 4).map((s, n) =>
      q(
        "technical",
        s,
        [
          `You list ${s}. Describe a real problem you solved with it and why it was the right choice.`,
          `How would you debug something built with ${s} that is correct in testing but fails in production?`,
          `What is a limitation of ${s} that you have run into, and how did you work around it?`,
          `Explain ${s} to a new teammate: when would you use it, and when would you not?`,
        ][n]!,
      ),
    ),
    q("technical", role, `As a ${role}${at}, you are asked to ship a first version of a new feature in two weeks. How would you plan it?`),
    q("technical", role, "A system you own suddenly gets much slower. How do you find the cause?"),
  ];

  const opener = q("behavioural", role, `To start, tell me about yourself and why you want to work as a ${role}${at}.`);
  const count = Math.max(1, brief.count);
  if (brief.type === "technical") return technical.slice(0, count);
  if (brief.type === "behavioural") return [opener, ...behavioural].slice(0, count);
  const rest = behavioural.flatMap((b, i) => (technical[i] ? [technical[i]!, b] : [b]));
  return [opener, ...rest].slice(0, count);
}

/** The interviewer's own sense of whether there is more to hear. */
export function ruleFollowUp(question: Question, answer: string): string | undefined {
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  if (words < 25) return "Could you tell me more? Walk me through one specific example, step by step.";
  if (words < 120 && !/\bI\s+(\w+ed|built|led|wrote|made|ran|took|set|chose|found|began|drove|taught)\b/i.test(answer))
    return "What did you personally do there, as opposed to the team?";
  if (words < 90 && !/\d/.test(answer))
    return question.kind === "technical" ? "How did you measure that it worked? Any figures you remember?" : "What was the result in the end, and how big was the effect?";
  return undefined;
}

const SYSTEM = "You are a polite, direct job interviewer. You only ask questions. Never judge, grade or coach the candidate.";

const asQuestion = (line: string) => {
  const text = line.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").replace(/^["']|["']$/g, "").trim();
  return text.length > 15 && text.length < 320 && text.includes("?") ? text : undefined;
};

/** Rules plan the interview; the model, if given, rewords it around the resume. Any trouble keeps the rules. */
export async function plan(brief: Brief, chat?: Chat, random: () => number = Math.random): Promise<Question[]> {
  const planned = planQuestions(brief, random);
  if (!chat) return planned;
  try {
    const facts = brief.items.filter((i) => i.kind === "experience" || i.kind === "project").slice(0, 10).map((i) => `- ${short(`${i.title} ${i.organisation}: ${i.text}`, 30)}`).join("\n");
    const reply = await chat(
      [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: `Role: ${brief.role} ${brief.company}\nResume facts:\n${facts}\n\nRewrite each interview question below so it sounds natural and fits this role. Keep the order and the subject. One question per line, nothing else.\n${planned.map((p) => p.text).join("\n")}`,
        },
      ],
      { maxTokens: 700, temperature: 0.5 },
    );
    const lines = reply.split("\n").map(asQuestion).filter((l) => l !== undefined);
    return lines.length === planned.length ? planned.map((p, i) => ({ ...p, text: lines[i]! })) : planned;
  } catch {
    return planned;
  }
}

/** At most one follow-up per question, and only for a thin answer. */
export async function followUp(question: Question, answer: string, chat?: Chat): Promise<string | undefined> {
  const fallback = ruleFollowUp(question, answer);
  if (!fallback || !chat) return fallback;
  try {
    const reply = await chat(
      [
        { role: "system", content: SYSTEM },
        { role: "user", content: `You asked: ${question.text}\nThe candidate said: ${answer}\nAsk one short follow-up question about what they said. Reply with the question only.` },
      ],
      { maxTokens: 80 },
    );
    return asQuestion(reply.split("\n")[0] ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}

/** The evaluator agent: scores finished answers. The interviewer never sees anything in this file. */
import type { Chat } from "../lib/ai/llm";
import { findSkills } from "../lib/skills";
import type { Exchange, Question } from "./types";

export const CRITERIA = ["structure", "specifics", "relevance", "length", "filler"] as const;
export type Criterion = (typeof CRITERIA)[number];
export const LABELS: Record<Criterion, string> = { structure: "Structure", specifics: "Specifics and numbers", relevance: "Relevance", length: "Length", filler: "Filler words" };

export interface Evaluation {
  scores: Record<Criterion, number>; // 1 to 5
  overall: number;
  quote: string; // from the answer
  improvement: string;
  fillers: string[];
  words: number;
}

const IMPROVE: Record<Criterion, string> = {
  structure: "Use a clear shape: the situation, the task, what you did, then the result.",
  specifics: "Add a number: how many, how fast, how much it changed, or for whom.",
  relevance: "Answer the exact question first, using its own subject, then add background.",
  length: "Aim for one to two minutes spoken, about 120 to 220 words.",
  filler: "Pause instead of filling: drop words such as um, like and basically.",
};

const FILLER = /\b(um+|uh+|erm|you know|i mean|basically|actually|literally|sort of|kind of|stuff like that)\b|(?<=,\s)like\b|\blike(?=,)/gi;

const CUES = [
  /\b(when|while|during|at the time|last (year|summer|semester)|in my|at my|we had|there was)\b/i,
  /\b(goal|needed|had to|task|problem|challenge|asked to|responsible|requirement)\b/i,
  /\bI\s+(\w+ed|built|led|wrote|made|ran|took|set|chose|found|began|drove|taught)\b/,
  /\b(result|as a result|so that|which (meant|led)|in the end|reduced|increased|improved|cut|saved|shipped|now|outcome|learned)\b/i,
];

const STOP = new Set("about your you the and for with that this what how when why did does was were are have has had tell time me a an of to in on it is would could walk through describe one real".split(" "));
const keywords = (text: string) => [...new Set((text.toLowerCase().match(/[a-z][a-z0-9+#.]{2,}/g) ?? []).map((w) => w.replace(/\.+$/, "").replace(/(ing|ed|s)$/, "")).filter((w) => w.length > 2 && !STOP.has(w)))];

const NUMBER = /\d[\d,.]*\s?(%|x\b|ms\b|k\b|m\b)?|\b(two|three|four|five|six|seven|eight|nine|ten|twenty|hundred|thousand|million|half|double[d]?)\b/gi;

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

function quoteFrom(answer: string): string {
  const weigh = (s: string) => (s.match(NUMBER)?.length ?? 0) * 2 + CUES.filter((c) => c.test(s)).length;
  const best = sentences(answer).sort((a, b) => weigh(b) - weigh(a))[0] ?? "";
  return best.length > 180 ? `${best.slice(0, 177)}...` : best;
}

const band = (value: number, steps: number[]) => 1 + steps.filter((s) => value >= s).length;

export function evaluate(question: Question, answer: string, context: string[] = []): Evaluation {
  const text = answer.trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  const fillers = (text.match(FILLER) ?? []).map((f) => f.toLowerCase());
  const numbers = text.match(NUMBER)?.length ?? 0;
  const skills = findSkills(text).length;
  const asked = keywords(`${question.text} ${question.topic}`);
  const said = new Set(keywords(text));
  const background = new Set(keywords(context.join(" ")));
  const shared = asked.filter((w) => said.has(w)).length;
  const grounded = [...said].filter((w) => background.has(w)).length;

  const scores: Record<Criterion, number> = {
    structure: 1 + CUES.filter((c) => c.test(text)).length,
    specifics: numbers >= 2 ? 5 : numbers === 1 ? 4 : band(skills, [1, 2]),
    relevance: Math.min(5, 1 + Math.min(shared, 3) + (grounded >= 2 ? 1 : 0) + (words >= 60 ? 1 : 0)),
    length: words > 450 ? 2 : words > 350 ? 3 : words > 260 ? 4 : band(words, [20, 40, 60, 90]),
    filler: words < 10 ? 1 : 6 - band((fillers.length / words) * 100, [1, 2.5, 4, 6]),
  };
  // A very short answer cannot be good at anything.
  if (words < 15) for (const c of CRITERIA) scores[c] = Math.min(scores[c], 2);

  const weakest = [...CRITERIA].sort((a, b) => scores[a] - scores[b])[0]!;
  const overall = Math.round((CRITERIA.reduce((sum, c) => sum + scores[c], 0) / CRITERIA.length) * 10) / 10;
  return { scores, overall, quote: quoteFrom(text), improvement: IMPROVE[weakest], fillers, words };
}

export const fullAnswer = (e: Exchange) => [e.answer, e.followUpAnswer].filter(Boolean).join("\n");

/** Rules score every answer; the model, if given, judges relevance and words the improvement. */
export async function assess(exchange: Exchange, context: string[] = [], chat?: Chat): Promise<Evaluation> {
  const answer = fullAnswer(exchange);
  const result = evaluate(exchange.question, answer, context);
  if (!chat || result.words < 15) return result;
  try {
    const reply = await chat(
      [
        { role: "system", content: "You grade one interview answer. Reply with JSON only." },
        {
          role: "user",
          content: `Question: ${exchange.question.text}\nAnswer: ${answer}\nReturn {"relevance": 1-5 (does it answer the question), "improvement": "one concrete sentence of advice about this answer"}.`,
        },
      ],
      { maxTokens: 160, temperature: 0.2 },
    );
    const parsed = JSON.parse(reply.match(/\{[\s\S]*\}/)?.[0] ?? "") as { relevance?: unknown; improvement?: unknown };
    const relevance = Number(parsed.relevance);
    if (Number.isInteger(relevance) && relevance >= 1 && relevance <= 5) result.scores.relevance = relevance;
    if (typeof parsed.improvement === "string" && parsed.improvement.trim().length > 10) result.improvement = parsed.improvement.trim().slice(0, 300);
    result.overall = Math.round((CRITERIA.reduce((sum, c) => sum + result.scores[c], 0) / CRITERIA.length) * 10) / 10;
    return result;
  } catch {
    return result;
  }
}

export interface Summary {
  overall: number;
  strengths: string[];
  practise: string[]; // two things
}

export function summarise(results: Evaluation[]): Summary {
  const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const ranked = CRITERIA.map((c) => ({ c, score: mean(results.map((r) => r.scores[c])) })).sort((a, b) => b.score - a.score);
  const strong = ranked.filter((r) => r.score >= 3.5).slice(0, 2);
  return {
    overall: Math.round(mean(results.map((r) => r.overall)) * 10) / 10,
    strengths: strong.map((r) => `${LABELS[r.c]} (${r.score.toFixed(1)} of 5)`),
    practise: ranked.slice(-2).reverse().map((r) => `${LABELS[r.c]}: ${IMPROVE[r.c]}`),
  };
}

export function reportText(title: string, exchanges: Exchange[], results: Evaluation[]): string {
  const summary = summarise(results);
  const lines = [`Interview practice: ${title}`, `Overall: ${summary.overall} of 5`, "", "Strengths:", ...(summary.strengths.length ? summary.strengths : ["None yet. Keep practising."]).map((s) => `- ${s}`), "", "Practise next:", ...summary.practise.map((s) => `- ${s}`)];
  exchanges.forEach((e, i) => {
    const r = results[i];
    if (!r) return;
    lines.push("", `Question ${i + 1}: ${e.question.text}`, `Answer: ${e.answer || "(no answer)"}`);
    if (e.followUp) lines.push(`Follow-up: ${e.followUp}`, `Answer: ${e.followUpAnswer || "(no answer)"}`);
    lines.push(`Score: ${r.overall} of 5 (${CRITERIA.map((c) => `${LABELS[c].toLowerCase()} ${r.scores[c]}`).join(", ")})`);
    if (r.quote) lines.push(`Evidence: "${r.quote}"`);
    lines.push(`Improve: ${r.improvement}`);
  });
  return `${lines.join("\n")}\n`;
}

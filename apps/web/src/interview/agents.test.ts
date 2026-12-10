import type { VaultItem } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import type { Message } from "../lib/ai/llm";
import { assess, CRITERIA, evaluate, reportText, summarise } from "./evaluator";
import { followUp, plan, planQuestions, ruleFollowUp, skillsFor, type Brief } from "./interviewer";
import type { Question } from "./types";

const item = (id: string, kind: VaultItem["kind"], title: string, text: string, organisation = ""): VaultItem => ({ id, kind, title, organisation, text, start: "", end: "", sources: [], needsReview: false });
const brief: Brief = {
  items: [item("1", "project", "LaneFinder", "Detects road lanes with PyTorch"), item("2", "experience", "ML Intern", "Cut inference time by 40% on edge devices", "Acme"), item("3", "skill", "", "Languages: Python, Docker, PyTorch")],
  role: "ML Engineer",
  company: "Initech",
  notes: "Needs Docker",
  type: "mixed",
  count: 5,
};
const first = () => 0;
const question: Question = { kind: "technical", topic: "LaneFinder", text: "Walk me through your project LaneFinder." };
const good =
  "In my final year we had a problem: LaneFinder missed lanes at night. I rebuilt the training set with 4,000 night frames, " +
  "I wrote augmentation in PyTorch, and I compared three models on a held-out set. I chose the smallest one because it ran on the target board. " +
  "As a result night recall improved from 62% to 88% and the project shipped to the team that now uses it every week. " +
  "I learned to check the data before changing the model, and I would add a regression set earlier next time.";

describe("interviewer", () => {
  it("asks about the resume and the role", () => {
    const text = planQuestions(brief, first).map((q) => q.text).join(" ");
    expect(planQuestions(brief, first)).toHaveLength(5);
    expect(text).toContain("LaneFinder");
    expect(text).toContain("Acme");
    expect(text).toContain("ML Engineer at Initech");
    expect(skillsFor(brief)[0]).toBe("Docker");
  });
  it("keeps to the chosen type", () => {
    for (const type of ["technical", "behavioural"] as const) expect(planQuestions({ ...brief, type }, first).every((q) => q.kind === type)).toBe(true);
  });
  it("follows up only on thin answers", () => {
    expect(ruleFollowUp(question, "It was fine.")).toBeDefined();
    expect(ruleFollowUp(question, good)).toBeUndefined();
  });
  it("never sees the scoring rubric", async () => {
    const seen: string[] = [];
    const chat = async (messages: Message[]) => (seen.push(...messages.map((m) => m.content)), "nonsense");
    expect(await plan(brief, chat, first)).toEqual(planQuestions(brief, first));
    expect(await followUp(question, "Short.", chat)).toBe(ruleFollowUp(question, "Short."));
    for (const word of ["score", "filler", "rubric", "1-5"]) expect(seen.join(" ").toLowerCase()).not.toContain(word);
  });
});

describe("evaluator", () => {
  it("scores a detailed answer above a vague one, with evidence", () => {
    const strong = evaluate(question, good);
    const weak = evaluate(question, "Um, basically it was, you know, kind of a project and stuff like that.");
    expect(strong.overall).toBeGreaterThan(weak.overall + 1.5);
    expect(good).toContain(strong.quote);
    expect(weak.scores.filler).toBeLessThanOrEqual(2);
    expect(weak.fillers).toContain("basically");
  });
  it("handles no answer", () => {
    const empty = evaluate(question, "");
    expect(empty.quote).toBe("");
    for (const c of CRITERIA) expect(empty.scores[c]).toBeGreaterThanOrEqual(1);
    expect(empty.overall).toBeLessThanOrEqual(2);
  });
  it("falls back to rules when the model fails", async () => {
    const exchange = { question, answer: good };
    const broken = async () => {
      throw new Error("out of memory");
    };
    expect(await assess(exchange, [], broken)).toEqual(evaluate(question, good));
    expect((await assess(exchange, [], async () => '{"relevance": 2, "improvement": "Name the board you used."}')).scores.relevance).toBe(2);
  });
  it("writes a report with two things to practise", () => {
    const results = [evaluate(question, good)];
    expect(summarise(results).practise).toHaveLength(2);
    expect(reportText("ML Engineer", [{ question, answer: good }], results)).toContain("Question 1: Walk me through");
  });
});

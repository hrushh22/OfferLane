// @vitest-environment node
import type { Lane, VaultItem } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import { explain } from "./explain";
import { laneVector } from "./lane";
import { compare, nextToLabel } from "./labelling";
import { learnWeights } from "./learn";
import { breakdown, cosine, defaultWeights, meaningValue, total } from "./score";
import { wordPieces } from "./tokenizer";

describe("matching", () => {
  it("shares the meaning points out when meaning match is off", () => {
    expect(total(breakdown([1, 1, 1, null]))).toBe(100);
    expect(total(breakdown([1, 0, 0, 0]))).toBe(35);
    expect(breakdown([1, 0, 0, null]).map((p) => p.name)).toEqual(["Skills", "Title", "Keywords"]);
  });
  it("learns which parts your answers follow", () => {
    const answers = Array.from({ length: 20 }, (_, i) => ({ features: [i % 2, 0.5, 0.5, null], good: i % 2 === 1 }));
    expect(learnWeights(answers.slice(0, 4))).toBeUndefined();
    expect(learnWeights(answers.map((a) => ({ ...a, good: true })))).toBeUndefined();
    const weights = learnWeights(answers)!;
    expect(weights[0]).toBeGreaterThan(defaultWeights[0]);
    expect(weights.reduce((a, b) => a + b)).toBeCloseTo(100);
  });
  it("splits words into pieces as BERT does", () => {
    const tokenize = wordPieces(["[PAD]", "[UNK]", "[CLS]", "[SEP]", "engine", "##er", "c", "+", "cafe", "."].join("\n"));
    expect(tokenize("Engineer C++ café. zzz")).toEqual([2, 4, 5, 6, 7, 7, 8, 9, 1, 3]);
    expect(tokenize("engineer engineer", 4)).toEqual([2, 4, 5, 3]);
  });
  it("compares directions", () => {
    expect(cosine([1, 0], [5, 0])).toBeCloseTo(1);
    expect([meaningValue(0.4), meaningValue(0.9)]).toEqual([0, 1]);
  });
  it("asks about jobs from the whole list, once each", () => {
    const ranked = Array.from({ length: 150 }, (_, i) => ({ job: { id: String(i) }, fit: { lane: { id: "l" } } })) as never[];
    const answered = new Map<string, boolean>();
    const asked = Array.from({ length: 3 }, () => {
      const id = (nextToLabel(ranked, answered, new Set()) as unknown as { job: { id: string } }).job.id;
      answered.set(`l|${id}`, true);
      return Number(id);
    });
    expect([asked[0] < 20, asked[1] >= 20 && asked[1] < 100, asked[2] >= 100]).toEqual([true, true, true]);
  });
  it("compares ways of scoring on the answers", () => {
    const label = (i: number, good: boolean) => ({ laneId: "l", jobId: String(i), good, features: good ? [0, 0, 0, 1] : [0, 0, 1, 0] }) as never;
    const result = compare([label(0, true), label(1, false), label(2, false), label(3, false), label(4, false)])!;
    expect(result.rows[2]).toMatchObject({ ndcg: 1, mrr: 1 });
    expect(result.rows[0].mrr).toBeCloseTo(0.2);
    expect(compare([label(0, true)])).toBeUndefined();
  });
  it("backs each skill with a fact, or says where it is or that it is nowhere", () => {
    const item = (kind: string, text: string) => ({ kind, text, title: "", sources: [] }) as unknown as VaultItem;
    const lanes = [
      { lane: { id: "a", name: "A" } as Lane, items: [item("skill", "Python"), item("project", "Built it in Python")] },
      { lane: { id: "b", name: "B" } as Lane, items: [item("skill", "SQL")] },
    ];
    const result = explain(["Python", "SQL", "Rust"], "a", lanes);
    expect(result.evidence.map((e) => e.fact.text)).toEqual(["Built it in Python"]);
    expect([result.elsewhere, result.absent]).toEqual([[{ skill: "SQL", lane: "B" }], ["Rust"]]);
  });
  it("builds a lane vector from its aim and its facts", async () => {
    const facts = { lane: { name: "x", targetTitles: [] } as unknown as Lane, items: [{ kind: "project", title: "t", text: "b" } as VaultItem] };
    const vector = await laneVector(facts, async (text) => Float32Array.from(text.startsWith("x") ? [1, 0] : [0, 1]));
    expect(vector[0]).toBeCloseTo(vector[1]);
  });
});

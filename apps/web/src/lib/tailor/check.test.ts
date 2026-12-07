import { describe, expect, it } from "vitest";
import { checkResume } from "./check";
import type { Resume } from "./plan";

const bullet = (id: string, text: string) => ({ id, source: text, text, score: 0, include: true });
const resume: Resume = {
  header: ["Jack Rivera", "jack@example.com | (555) 010-4477 | github.com/jack-demo"],
  sections: [
    { kind: "experience", entries: [{ title: "Intern", organisation: "Example Labs", start: "2024-06", end: "2024-08", bullets: [
      bullet("a", "Cut p95 API latency from 900 ms to 240 ms by fixing N+1 queries in PostgreSQL"),
      bullet("b", "Responsible for various internal tools"),
      bullet("c", "I build dashboards for the team every week with care"),
    ] }] },
    { kind: "skill", entries: [{ title: "", organisation: "", start: "", end: "", bullets: [bullet("s", "Python, PostgreSQL")] }] },
  ],
};

describe("resume check", () => {
  it("flags weak lines and the job's skills the page lacks, and leaves good lines alone", () => {
    const found = checkResume(resume, "We need Python, Kubernetes and PostgreSQL.");
    const about = (id: string) => found.filter((f) => f.bullet === id).map((f) => f.rule).sort();
    expect(about("a")).toEqual([]);
    expect(about("b")).toEqual(["filler", "length", "result", "verb"]);
    expect(about("c")).toEqual(["result", "verb", "voice"]);
    expect(found.filter((f) => !f.bullet).map((f) => f.text)).toEqual([
      "The ad asks for Kubernetes, which the page doesn't mention. Add only what you have.",
    ]);
  });
  it("asks for contact details that are missing", () => {
    expect(checkResume({ ...resume, header: ["Jack Rivera"] }, "").filter((f) => f.rule === "contact")).toHaveLength(3);
  });
});

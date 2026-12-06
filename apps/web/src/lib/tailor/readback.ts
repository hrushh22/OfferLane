import type { Line } from "../resume/parse";
import { sectionOf } from "../resume/parse";
import { blocks } from "./layout";
import type { Resume } from "./plan";

const flat = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, "");

export interface ReadBack {
  total: number;
  lost: string[]; // text on the page that didn't come back out
  headings: string[]; // section headings a parser wouldn't recognise
}

/** Compares the text read out of the finished file with what was meant to be on it, as an applicant system would. */
export function readBack(resume: Resume, lines: Line[]): ReadBack {
  const text = flat(lines.map((l) => l.text).join(""));
  const wanted = blocks(resume).flatMap((b) => (b.type === "entry" ? [...b.text.split(" | "), b.right] : [b.text])).filter(Boolean);
  const found = new Set(lines.map((l) => sectionOf(l.text)).filter(Boolean));
  return {
    total: wanted.length,
    lost: wanted.filter((w) => !text.includes(flat(w))),
    headings: blocks(resume)
      .filter((b) => b.type === "heading" && !found.has(sectionOf(b.text)))
      .map((b) => b.text),
  };
}

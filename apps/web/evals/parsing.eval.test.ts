// @vitest-environment node
import { JSDOM } from "jsdom";
import mammoth from "mammoth";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, it } from "vitest";
import { htmlLines, readPdf } from "../src/lib/resume/extract";
import { parseResume, type Line, type ParsedResume } from "../src/lib/resume/parse";
import { layout, resume, styles, toDocx, toPdf, type Gold } from "./synthetic";

globalThis.DOMParser = new JSDOM("").window.DOMParser;
// The synthetic files use the standard PDF fonts, which are not needed to read text.
const quiet = { getDocument: (options: object) => pdfjs.getDocument({ ...options, verbosity: 0 }) } as unknown as typeof pdfjs;

const goldFields = (g: Gold) => [
  `name=${g.name}`, `email=${g.email}`, `phone=${g.phone}`,
  ...(["experience", "projects", "education"] as const).flatMap((section) => {
    const kind = section === "projects" ? "project" : section;
    return g[section].flatMap((e) => {
      const key = `${kind}|${e.title}|${e.organisation}|${e.start}|${e.end}`;
      return e.bullets.length ? e.bullets.map((b) => `${key}|${b}`) : [`${key}|${e.title}, ${e.organisation}`];
    });
  }).flatMap(entryFields),
  ...g.skills.map((s) => `skill=${s}`),
];

// One scored field per attribute of each fact, tied to that fact's text.
function entryFields(row: string): string[] {
  const [kind, title, organisation, start, end, text] = row.split("|");
  return Object.entries({ text, title, organisation, start, end }).filter(([, v]) => v).map(([field, v]) => `${kind}.${field}[${text}]=${v}`);
}

const foundFields = (p: ParsedResume) => [
  `name=${p.contact.name}`, `email=${p.contact.email}`, `phone=${p.contact.phone}`,
  ...p.items.flatMap((i) => (i.kind === "skill" ? [`skill=${i.text}`] : entryFields([i.kind, i.title, i.organisation, i.start, i.end, i.text].join("|")))),
];

function matches(expected: string[], actual: string[]): number {
  const left = new Map<string, number>();
  for (const f of expected) left.set(f, (left.get(f) ?? 0) + 1);
  return actual.filter((f) => {
    const n = left.get(f) ?? 0;
    left.set(f, n - 1);
    return n > 0;
  }).length;
}

it("reads 200 synthetic resumes in ten styles, as PDF and Word, with field F1 of at least 0.95", async () => {
  const scores = new Map<string, { hit: number; expected: number; actual: number }>();
  const misses = new Map<string, string>();
  for (let i = 0; i < 200; i += 1) {
    const style = styles[i % styles.length];
    const gold = resume(i + 1);
    const blocks = layout(gold, style);
    const files: [string, () => Promise<Line[]>][] = [
      ["pdf", async () => readPdf(quiet, new Uint8Array(await toPdf(blocks, style)))],
      ["docx", async () => htmlLines((await mammoth.convertToHtml({ buffer: await toDocx(blocks) })).value)],
    ];
    for (const [format, read] of files) {
      const expected = goldFields(gold);
      const actual = foundFields(parseResume(await read()));
      const key = `${format} style ${i % styles.length}`;
      const s = scores.get(key) ?? { hit: 0, expected: 0, actual: 0 };
      scores.set(key, { hit: s.hit + matches(expected, actual), expected: s.expected + expected.length, actual: s.actual + actual.length });
      const missing = expected.filter((f) => !actual.includes(f));
      if (missing.length && !misses.has(key)) misses.set(key, `missing ${missing.slice(0, 2).join(" ; ")} | extra ${actual.filter((f) => !expected.includes(f)).slice(0, 2).join(" ; ")}`);
    }
  }
  const total = { hit: 0, expected: 0, actual: 0 };
  for (const [key, s] of scores) {
    total.hit += s.hit;
    total.expected += s.expected;
    total.actual += s.actual;
    process.stdout.write(`${key}: F1 ${((2 * s.hit) / (s.expected + s.actual)).toFixed(3)} ${misses.get(key) ?? ""}`);
  }
  const f1 = (2 * total.hit) / (total.expected + total.actual);
  process.stdout.write(`overall field F1 ${f1.toFixed(4)} over ${total.expected} fields\n`);
  expect(f1).toBeGreaterThanOrEqual(0.95);
}, 120_000);

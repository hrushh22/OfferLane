import type { Entry, Kind, Resume, Section } from "./plan";

export const HEADINGS: Record<Kind, string> = {
  summary: "Summary",
  experience: "Experience",
  project: "Projects",
  education: "Education",
  publication: "Publications",
  skill: "Skills",
  award: "Awards",
  other: "Activities",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function date(iso: string): string {
  if (iso === "present") return "Present";
  const [year, month] = iso.split("-");
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}

export const dates = (e: Entry) => [e.start, e.end].filter(Boolean).map(date).join(" – ");

export type Block =
  | { type: "name" | "contact" | "heading" | "text" | "bullet"; text: string }
  | { type: "entry"; text: string; right: string };

const shown = (e: Entry) => e.bullets.filter((b) => b.include && b.text.trim());

/** A project whose lines were all left out goes with them; jobs and schools stay. */
const visible = (s: Section) => s.entries.filter((e) => shown(e).length > 0 || (e.bullets.length === 0 && e.title) || s.kind === "experience" || s.kind === "education");

/** The page as a flat list, so every output format says exactly the same thing. */
export function blocks(resume: Resume): Block[] {
  const [name = "", ...contact] = resume.header;
  const out: Block[] = [];
  if (name) out.push({ type: "name", text: name });
  for (const line of contact) out.push({ type: "contact", text: line });
  for (const section of resume.sections) {
    const entries = visible(section);
    if (entries.length === 0) continue;
    out.push({ type: "heading", text: HEADINGS[section.kind] });
    for (const entry of entries) {
      if (entry.title) out.push({ type: "entry", text: [entry.title, entry.organisation].filter(Boolean).join(" | "), right: dates(entry) });
      const lines = shown(entry).map((b) => b.text.trim());
      if (section.kind === "skill") {
        if (lines.length) out.push({ type: "text", text: lines.join(", ") });
      } else {
        for (const text of lines) out.push({ type: section.kind === "summary" ? "text" : "bullet", text });
      }
    }
  }
  return out;
}

export function toText(resume: Resume): string {
  return blocks(resume)
    .map((b) => {
      if (b.type === "heading") return `\n${b.text.toUpperCase()}`;
      if (b.type === "bullet") return `• ${b.text}`;
      if (b.type === "entry") return b.right ? `${b.text} | ${b.right}` : b.text;
      return b.text;
    })
    .join("\n");
}

const LATEX: Record<string, string> = { "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
const tex = (text: string) => text.replace(/[\\~^&%$#_{}]/g, (c) => LATEX[c] ?? `\\${c}`);

export function toLatex(resume: Resume): string {
  const body: string[] = [];
  let list = false;
  for (const b of blocks(resume)) {
    if (list && b.type !== "bullet") body.push("\\end{itemize}");
    if (!list && b.type === "bullet") body.push("\\begin{itemize}");
    list = b.type === "bullet";
    if (b.type === "name") body.push(`{\\LARGE\\bfseries ${tex(b.text)}}\\par`);
    else if (b.type === "heading") body.push(`\\section*{${tex(b.text)}}`);
    else if (b.type === "entry") body.push(`\\textbf{${tex(b.text)}}\\hfill ${tex(b.right)}\\par`);
    else if (b.type === "bullet") body.push(`  \\item ${tex(b.text)}`);
    else body.push(`${tex(b.text)}\\par`);
  }
  if (list) body.push("\\end{itemize}");
  return [
    "\\documentclass[10pt]{article}",
    "\\usepackage[margin=0.7in]{geometry}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage{enumitem}",
    "\\setlist{nosep,leftmargin=1.2em}",
    "\\setlength{\\parindent}{0pt}",
    "\\pagestyle{empty}",
    "\\begin{document}",
    ...body,
    "\\end{document}",
    "",
  ].join("\n");
}

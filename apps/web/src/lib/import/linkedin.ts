import { toIsoDate, type Draft } from "../resume/parse";
import { draft } from "./draft";

/** RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') cell += source[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") {
      rows[rows.length - 1].push(cell);
      cell = "";
      if (c === "\n") rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows[rows.length - 1].push(cell);
  const [head, ...body] = rows.filter((r) => r.some((v) => v.trim()));
  return head ? body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))) : [];
}

type Files = Partial<Record<"Positions" | "Education" | "Projects" | "Skills", string>>;

export function fromLinkedinCsv(files: Files): Draft[] {
  const rows = (name: keyof Files) => parseCsv(files[name] ?? "");
  const dates = (from: string, to: string) => ({ start: toIsoDate(from ?? ""), end: toIsoDate(to || (from ? "present" : "")) });
  const items = [
    ...rows("Positions").map((r) => ({ kind: "experience" as const, title: r.Title, organisation: r["Company Name"], ...dates(r["Started On"], r["Finished On"]), text: r.Description || `${r.Title}, ${r["Company Name"]}` })),
    ...rows("Education").map((r) => ({ kind: "education" as const, title: r["School Name"], organisation: r["Degree Name"], ...dates(r["Start Date"], r["End Date"]), text: [r["School Name"], r["Degree Name"]].filter(Boolean).join(", ") })),
    ...rows("Projects").map((r) => ({ kind: "project" as const, title: r.Title, ...dates(r["Started On"], r["Finished On"]), text: r.Description || r.Title })),
    ...rows("Skills").map((r) => ({ kind: "skill" as const, text: r.Name })),
  ];
  return items.filter((item) => item.text).map((item, i) => draft(i, item));
}

/** Reads the zip from LinkedIn's "Get a copy of your data". Only four files are opened. */
export async function fromLinkedinZip(data: ArrayBuffer): Promise<Draft[]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const files: Files = {};
  for (const name of ["Positions", "Education", "Projects", "Skills"] as const) {
    files[name] = await zip.file(new RegExp(`(^|/)${name}\\.csv$`, "i"))[0]?.async("string");
  }
  return fromLinkedinCsv(files);
}

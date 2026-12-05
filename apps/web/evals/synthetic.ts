// Synthetic resumes with known answers, laid out in ten styles and written as real PDF and Word files.
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";

export interface Entry {
  title: string;
  organisation: string;
  start: string;
  end: string;
  bullets: string[];
}
export interface Gold {
  name: string;
  email: string;
  phone: string;
  experience: Entry[];
  projects: Entry[];
  education: Entry[];
  skills: string[];
}

export function random(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const first = ["Ava", "Noah", "Priya", "Mateo", "Lin", "Zara", "Omar", "Elena", "Kofi", "Maya"];
const last = ["Nguyen", "Okafor", "Patel", "Garcia", "Kim", "Haddad", "Novak", "Silva", "Brown", "Sato"];
const roles = ["Software Engineer", "Data Analyst", "Research Assistant", "Machine Learning Intern", "Robotics Engineer", "Product Designer", "Hardware Engineering Intern", "Data Engineer"];
const companies = ["Northwind Labs", "Bluepeak Systems", "Orchard Analytics", "Kestrel Robotics", "Lumen Health", "Quarry Software", "Harbor Devices", "Meadow AI"];
const schools = ["Example State University", "Sample Institute of Technology", "Placeholder College", "Demo Polytechnic University"];
const degrees = ["B.S. in Computer Science", "M.S. in Data Science", "B.E. in Electrical Engineering", "M.S. in Robotics"];
const verbs = ["Built", "Designed", "Shipped", "Automated", "Rewrote", "Measured", "Led", "Tested"];
const objects = ["a billing pipeline", "the onboarding flow", "a sensor driver", "an evaluation suite", "the search service", "a reporting dashboard", "a motion planner", "the data warehouse"];
const results = ["cutting costs by 32%", "saving 6 hours a week", "used by 14 teams", "raising accuracy from 81% to 93%", "with zero downtime", "for 2,000 daily users"];
const projectNames = ["Trail Mapper", "Quiet Inbox", "Pocket Ledger", "Garden Watch", "Echo Search", "Tide Tracker"];
const skillPool = ["Python", "TypeScript", "Go", "C++", "SQL", "React", "Docker", "PyTorch", "Spark", "Linux", "Terraform", "Figma"];
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function resume(seed: number): Gold {
  const next = random(seed * 7919);
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
  const some = <T>(list: T[], n: number) => [...list].map((v) => [next(), v] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((p) => p[1]);
  const month = (year: number) => `${year}-${String(1 + Math.floor(next() * 12)).padStart(2, "0")}`;
  const bullets = (n: number) => Array.from({ length: n }, () => `${pick(verbs)} ${pick(objects)}, ${pick(results)}`);
  const name = `${pick(first)} ${pick(last)}`;
  return {
    name,
    email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
    phone: `(555) ${100 + Math.floor(next() * 900)}-${1000 + Math.floor(next() * 9000)}`,
    experience: some(companies, 2 + Math.floor(next() * 2)).map((organisation, i) => ({
      title: pick(roles), organisation, start: month(2023 - 2 * i), end: i === 0 && next() > 0.5 ? "present" : month(2024 - 2 * i), bullets: bullets(2 + Math.floor(next() * 2)),
    })),
    projects: some(projectNames, 2).map((title) => ({ title, organisation: "", start: "", end: String(2020 + Math.floor(next() * 5)), bullets: bullets(1) })),
    education: [{ title: pick(schools), organisation: pick(degrees), start: month(2015), end: month(2019), bullets: [] }],
    skills: some(skillPool, 6),
  };
}

export interface Style {
  headings: [experience: string, projects: string, education: string, skills: string];
  upper: boolean;
  date: "short" | "long" | "numeric";
  dash: string;
  header: "one-line" | "two-lines" | "date-below";
  separator: string;
  bullet: string;
  skills: string;
  educationFirst: boolean;
}

const base: Style = { headings: ["Experience", "Projects", "Education", "Skills"], upper: false, date: "short", dash: " - ", header: "one-line", separator: " | ", bullet: "• ", skills: ", ", educationFirst: false };
export const styles: Style[] = [
  base,
  { ...base, upper: true, date: "long", dash: " – " },
  { ...base, header: "two-lines", headings: ["Work Experience", "Personal Projects", "Education", "Technical Skills"] },
  { ...base, date: "numeric", separator: " — ", bullet: "- " },
  { ...base, header: "date-below", headings: ["Professional Experience", "Selected Projects", "Education", "Core Skills"] },
  { ...base, bullet: "", skills: " | ", upper: true },
  { ...base, educationFirst: true, date: "long", dash: " to " },
  { ...base, header: "two-lines", separator: " · ", skills: "; ", headings: ["Employment History", "Academic Projects", "Education and Training", "Skills & Tools"] },
  { ...base, header: "date-below", upper: true, date: "numeric", bullet: "▪ " },
  { ...base, separator: ", ", bullet: "* ", headings: ["Relevant Experience", "Key Projects", "Academic Background", "Technologies"] },
];

function dateText(value: string, style: Style): string {
  if (!value) return "";
  if (value === "present") return "Present";
  const [year, month] = value.split("-");
  if (!month) return year;
  if (style.date === "numeric") return `${month}/${year}`;
  const name = monthNames[Number(month) - 1];
  return `${style.date === "long" ? name : name.slice(0, 3)} ${year}`;
}

export interface Block {
  type: "name" | "text" | "heading" | "line" | "bullet";
  text: string;
  right?: string;
}

export function layout(gold: Gold, style: Style): Block[] {
  const blocks: Block[] = [
    { type: "name", text: gold.name },
    { type: "text", text: `${gold.email} | ${gold.phone}` },
  ];
  const heading = (i: number) => blocks.push({ type: "heading", text: style.upper ? style.headings[i].toUpperCase() : style.headings[i] });
  const entries = (list: Entry[]) => {
    for (const e of list) {
      const dates = [e.start, e.end].map((d) => dateText(d, style)).filter(Boolean).join(style.dash);
      const both = [e.title, e.organisation].filter(Boolean).join(style.separator);
      if (style.header === "one-line") blocks.push({ type: "line", text: both, right: dates });
      else if (style.header === "two-lines") {
        blocks.push({ type: "line", text: e.title, right: dates });
        if (e.organisation) blocks.push({ type: "line", text: e.organisation });
      } else blocks.push({ type: "line", text: both }, { type: "line", text: dates });
      for (const b of e.bullets) blocks.push({ type: "bullet", text: b });
    }
  };
  const education = () => {
    heading(2);
    entries(gold.education);
  };
  if (style.educationFirst) education();
  heading(0);
  entries(gold.experience);
  heading(1);
  entries(gold.projects);
  if (!style.educationFirst) education();
  heading(3);
  blocks.push({ type: "text", text: gold.skills.join(style.skills) });
  return blocks;
}

export async function toPdf(blocks: Block[], style: Style): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([612, 792]);
  let y = 750;
  for (const block of blocks) {
    const size = block.type === "name" ? 18 : block.type === "heading" ? 12 : 10;
    const face = block.type === "name" || block.type === "heading" ? bold : font;
    y -= block.type === "heading" ? 22 : 15;
    if (y < 50) {
      page = doc.addPage([612, 792]);
      y = 750;
    }
    // WinAnsi has no small square, so that style draws no bullet mark: an indented line, as many real PDFs have.
    const mark = block.type === "bullet" && style.bullet !== "▪ " ? style.bullet : "";
    page.drawText(mark + block.text, { x: block.type === "bullet" ? 66 : 50, y, size, font: face });
    if (block.right) page.drawText(block.right, { x: 562 - font.widthOfTextAtSize(block.right, size), y, size, font });
  }
  return doc.save();
}

export async function toDocx(blocks: Block[]): Promise<Buffer> {
  const children = blocks.map((b) => {
    if (b.type === "heading") return new Paragraph({ text: b.text, heading: HeadingLevel.HEADING_2 });
    if (b.type === "bullet") return new Paragraph({ text: b.text, bullet: { level: 0 } });
    const runs = [new TextRun({ text: b.text, bold: b.type === "name" })];
    if (b.right) runs.push(new TextRun(`\t${b.right}`));
    return new Paragraph({ children: runs });
  });
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}

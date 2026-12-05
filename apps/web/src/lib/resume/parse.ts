import type { VaultItem } from "@offerlane/schema";

export interface Line {
  text: string;
  bullet?: boolean;
  heading?: boolean;
}

export interface Contact {
  name: string;
  email: string;
  phone: string;
  links: string[];
}

export type Draft = Omit<VaultItem, "id" | "sources" | "needsReview"> & { line: number };

export interface ParsedResume {
  contact: Contact;
  items: Draft[];
}

type Kind = VaultItem["kind"];

const SECTIONS: [Kind, RegExp][] = [
  ["summary", /^(professional |career )?(summary|profile|objective)$|^about( me)?$/],
  ["experience", /^((work|professional|relevant|research|industry|teaching) )?(experience|employment)( history)?$|^work history$/],
  ["project", /^((selected|academic|personal|key|technical) )?projects?( experience)?$/],
  ["education", /^education( and training)?$|^academic background$/],
  ["publication", /^((selected|research) )?publications?( and patents)?$/],
  ["skill", /^((technical|core|key) )?skills( and (tools|technologies|interests))?$|^technologies$/],
  ["award", /^(awards|honou?rs|achievements|certifications?|licen[cs]es)( and (awards|honou?rs|certifications?))?$/],
  ["other", /^(leadership|activities|volunteering|volunteer experience|interests|languages|extracurriculars?)( and (leadership|activities))?$/],
];

export function sectionOf(text: string): Kind | undefined {
  const key = text.trim().toLowerCase().replace(/&/g, "and").replace(/[:|]+$/, "").replace(/\s+/g, " ").trim();
  return SECTIONS.find(([, pattern]) => pattern.test(key))?.[0];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATE = `(?:${MONTH}\\s+\\d{4}|\\d{1,2}/\\d{4}|(?:19|20)\\d{2})`;
const RANGE = new RegExp(`\\(?\\b(${DATE})(?:\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now))?\\b\\)?`, "i");

export function toIsoDate(text: string): string {
  const value = text.trim().toLowerCase();
  if (!value) return "";
  if (/^(present|current|now)$/.test(value)) return "present";
  const year = value.match(/(19|20)\d{2}/)?.[0] ?? "";
  const numeric = value.match(/^(\d{1,2})\//)?.[1];
  const month = numeric ? Number(numeric) : MONTHS.indexOf(value.slice(0, 3)) + 1;
  return month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, "0")}` : year;
}

/** Removes a date or date range from a line. A lone date is treated as the end date. */
export function splitDates(text: string): { rest: string; start: string; end: string } {
  const match = text.match(RANGE);
  if (!match) return { rest: text.trim(), start: "", end: "" };
  const rest = text.replace(match[0], " ").replace(/\s+/g, " ").replace(/^[\s|,·•–—-]+|[\s|,·•–—(-]+$/g, "");
  const [, first, second] = match;
  return second ? { rest, start: toIsoDate(first), end: toIsoDate(second) } : { rest, start: "", end: toIsoDate(first) };
}

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /((?:\+|\()?\d[\d\s().-]{8,}\d)/;
const LINK = /\b(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|org|io|dev|net|edu|ai|me|app)(?:\/[^\s|,]*)?/gi;
const BULLET = /^\s*(?:[•▪◦●‣∙·*]|[-–]\s)\s*/;

function parseContact(lines: Line[]): Contact {
  const joined = lines.map((l) => l.text).join(" | ");
  const email = joined.match(EMAIL)?.[0] ?? "";
  const withoutEmail = joined.replace(new RegExp(EMAIL, "g"), " ");
  return {
    name: lines[0]?.text.split("|")[0].trim() ?? "",
    email,
    phone: withoutEmail.match(PHONE)?.[1].trim() ?? "",
    links: [...new Set(withoutEmail.match(LINK) ?? [])],
  };
}

const splitHeader = (text: string) =>
  text.split(/\s*(?:\||•|·|—|\s–\s|\s-\s|,\s| at )\s*/).map((s) => s.trim()).filter(Boolean);

function splitSkills(text: string): string[] {
  const body = text.replace(/^[^:]{1,40}:\s*/, "");
  // Split on separators, but not inside brackets: "AWS (S3, EC2)" is one skill.
  return body.split(/[,;|•·](?![^()]*\))/).map((s) => s.trim().replace(/\.$/, "")).filter((s) => s.length > 0 && s.length <= 60);
}

/** Turns resume lines into drafts for the vault. Nothing is invented: every draft quotes the line it came from. */
export function parseResume(input: Line[]): ParsedResume {
  const lines = input.map((l) => {
    const marked = BULLET.test(l.text);
    return { ...l, bullet: l.bullet || marked, text: l.text.replace(BULLET, "").replace(/\s+/g, " ").trim() };
  });
  const items: Draft[] = [];
  const header: Line[] = [];
  let section: Kind | undefined;
  let entry = { title: "", organisation: "", start: "", end: "" };
  let headerLines = 0;
  let sawBullet = false;
  let open: Draft | undefined; // the draft a wrapped line would continue
  let pending: number | undefined; // an entry header that has no bullet yet

  const empty = { title: "", organisation: "", start: "", end: "" };
  const add = (kind: Kind, text: string, line: number, extra: Partial<Draft> = {}) => {
    const draft: Draft = { kind, ...empty, ...extra, text, line };
    items.push(draft);
    return draft;
  };
  const flush = () => {
    if (pending !== undefined && section) add(section, [entry.title, entry.organisation].filter(Boolean).join(", "), pending, entry);
    pending = undefined;
  };

  lines.forEach((line, index) => {
    if (!line.text) return;
    const next = line.bullet ? undefined : sectionOf(line.text);
    if (next) {
      flush();
      section = next;
      entry = { ...empty };
      headerLines = 0;
      sawBullet = false;
      open = undefined;
      return;
    }
    if (!section) {
      header.push(line);
      return;
    }
    if (section === "skill") {
      for (const skill of splitSkills(line.text)) add("skill", skill, index);
      return;
    }
    if (section === "summary") {
      if (open) open.text += ` ${line.text}`;
      else open = add("summary", line.text, index);
      return;
    }
    if (section === "publication" || section === "award" || section === "other") {
      if (open && !line.bullet && /^[a-z(]/.test(line.text)) open.text += ` ${line.text}`;
      else open = add(section, line.text, index, { ...empty, end: splitDates(line.text).end });
      return;
    }
    if (line.bullet) {
      pending = undefined;
      sawBullet = true;
      open = add(section, line.text, index, entry);
      return;
    }
    if (open && sawBullet && /^[a-z(0-9%]/.test(line.text)) {
      open.text += ` ${line.text}`;
      return;
    }
    // A header line of an entry. After bullets, or after two header lines, a new entry starts.
    const dated = splitDates(line.text);
    const hasDate = Boolean(dated.start || dated.end);
    if (sawBullet || headerLines >= 2 || headerLines === 0 || (hasDate && (entry.start || entry.end))) {
      flush();
      entry = { ...empty };
      headerLines = 0;
      sawBullet = false;
    }
    const parts = splitHeader(dated.rest);
    if (!entry.title) [entry.title = "", entry.organisation = ""] = [parts[0], parts.slice(1).join(", ")];
    else if (!entry.organisation) entry.organisation = parts.join(", ");
    if (hasDate) [entry.start, entry.end] = [dated.start, dated.end];
    headerLines += 1;
    pending ??= index;
    open = undefined;
  });
  flush();
  return { contact: parseContact(header), items };
}

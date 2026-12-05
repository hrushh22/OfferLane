import type { Draft } from "../resume/parse";
import { draft } from "./draft";

const clean = (value: string) => value.replace(/\\[&%_#$]/g, (m) => m[1]).replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/** Reads one brace- or quote-delimited field, allowing nested braces. */
function field(entry: string, name: string): string {
  const start = entry.match(new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*`, "i"));
  if (!start) return "";
  let i = (start.index ?? 0) + start[0].length;
  const open = entry[i];
  if (open !== "{" && open !== '"') return clean(entry.slice(i).split(/[,\n}]/)[0]);
  let depth = 0;
  const from = ++i;
  for (; i < entry.length; i += 1) {
    if (entry[i] === "{") depth += 1;
    else if (entry[i] === "}") {
      if (open === "{" && depth === 0) break;
      depth -= 1;
    } else if (entry[i] === '"' && open === '"' && depth === 0) break;
  }
  return clean(entry.slice(from, i));
}

/** Publications from a BibTeX export, for example from Google Scholar. */
export function fromBibtex(source: string): Draft[] {
  return source
    .split(/^\s*@/m)
    .filter((entry) => /^\w+\s*\{/.test(entry) && !/^(comment|string|preamble)\b/i.test(entry))
    .flatMap((entry, index) => {
      const title = field(entry, "title");
      if (!title) return [];
      const venue = field(entry, "journal") || field(entry, "booktitle") || field(entry, "school") || field(entry, "publisher");
      const year = field(entry, "year");
      const authors = field(entry, "author").split(/\s+and\s+/).filter(Boolean).join("; ");
      return [draft(index, { kind: "publication", title, organisation: venue, end: year, text: [title, authors, venue, year].filter(Boolean).join(". ") })];
    });
}

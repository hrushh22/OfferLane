import { z } from "zod";
import type { Draft } from "../resume/parse";
import { draft } from "./draft";

const value = z.object({ value: z.string() }).nullish();
const works = z.object({
  group: z.array(
    z.object({
      "work-summary": z.array(
        z.object({
          title: z.object({ title: z.object({ value: z.string() }) }),
          "journal-title": value,
          "publication-date": z.object({ year: value }).nullish(),
        }),
      ),
    }),
  ),
});

/** Publications from a public ORCID record. */
export async function fromOrcid(link: string, fetcher: typeof fetch = fetch): Promise<Draft[]> {
  const id = link.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0];
  if (!id) throw new Error("Paste an ORCID iD such as 0000-0000-0000-0000.");
  const res = await fetcher(`https://pub.orcid.org/v3.0/${id}/works`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("ORCID did not return a public record for that iD.");
  return works.parse(await res.json()).group.flatMap((g, i) => {
    const work = g["work-summary"][0];
    if (!work) return [];
    const title = work.title.title.value;
    const venue = work["journal-title"]?.value ?? "";
    const year = work["publication-date"]?.year?.value ?? "";
    return [draft(i, { kind: "publication", title, organisation: venue, end: year, text: [title, venue, year].filter(Boolean).join(". ") })];
  });
}

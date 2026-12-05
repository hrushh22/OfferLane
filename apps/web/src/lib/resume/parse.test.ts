import { describe, expect, it } from "vitest";
import { groupLines, htmlLines, textLines } from "./extract";
import { parseResume, splitDates, toIsoDate } from "./parse";

const resume = `Sam Doe
sam@example.com | +1 555 010 9999 | github.com/samdoe

EXPERIENCE
Software Engineer | Acme Corp | Jan 2022 - Present
• Built the billing service used by 40 teams
  and kept it at 99.9% uptime
• Led a migration to Postgres
Intern
Globex, Springfield | 06/2021 - 08/2021
• Wrote tests

Education
State University | 2017 - 2021
B.S. in Physics

Technical Skills
Languages: Python, Go; Cloud: AWS (S3, EC2)`;

describe("dates", () => {
  it("normalises the common spellings", () => {
    expect(["March 2024", "Sept. 2023", "7/2020", "2019", "Present"].map(toIsoDate)).toEqual(["2024-03", "2023-09", "2020-07", "2019", "present"]);
  });
  it("treats a lone date as the end", () => {
    expect(splitDates("Fancy Award (May 2020)")).toEqual({ rest: "Fancy Award", start: "", end: "2020-05" });
  });
});

describe("parseResume", () => {
  const parsed = parseResume(textLines(resume));
  const of = (kind: string) => parsed.items.filter((i) => i.kind === kind);

  it("reads the contact block", () => {
    expect(parsed.contact).toEqual({ name: "Sam Doe", email: "sam@example.com", phone: "+1 555 010 9999", links: ["github.com/samdoe"] });
  });
  it("attaches bullets to their entry and joins wrapped lines", () => {
    expect(of("experience").map((i) => [i.title, i.organisation, i.start, i.end, i.text])).toEqual([
      ["Software Engineer", "Acme Corp", "2022-01", "present", "Built the billing service used by 40 teams and kept it at 99.9% uptime"],
      ["Software Engineer", "Acme Corp", "2022-01", "present", "Led a migration to Postgres"],
      ["Intern", "Globex, Springfield", "2021-06", "2021-08", "Wrote tests"],
    ]);
  });
  it("keeps an entry that has no bullets", () => {
    expect(of("education")).toMatchObject([{ title: "State University", organisation: "B.S. in Physics", start: "2017", end: "2021" }]);
  });
  it("splits skills without breaking brackets", () => {
    expect(of("skill").map((i) => i.text)).toEqual(["Python", "Go", "Cloud: AWS (S3, EC2)"]);
  });
});

describe("extractors", () => {
  it("orders PDF text and marks wide gaps", () => {
    const piece = (str: string, x: number, y: number) => ({ str, width: str.length * 5, transform: [1, 0, 0, 1, x, y] });
    expect(groupLines([piece("2024", 400, 700), piece("Engineer", 50, 700), piece("Top", 50, 720)])).toEqual([{ text: "Top" }, { text: "Engineer | 2024" }]);
  });
  it("reads indented sentences as bullets when the mark is not text", () => {
    const piece = (str: string, x: number, y: number) => ({ str, width: str.length * 5, transform: [1, 0, 0, 1, x, y] });
    const lines = groupLines([piece("Experience", 50, 720), piece("Engineer, Acme", 50, 700), piece("Built it", 70, 680), piece("in a week", 70, 665)]);
    expect(parseResume(lines).items).toMatchObject([{ title: "Engineer", organisation: "Acme", text: "Built it in a week" }]);
  });
  it("keeps list items from Word as bullets", () => {
    expect(htmlLines("<h2>Projects</h2><ul><li><p>Did it</p></li></ul>")).toEqual([{ text: "Projects", bullet: false }, { text: "Did it", bullet: true }]);
  });
});

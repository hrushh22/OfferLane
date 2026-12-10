import type { PDFFont } from "pdf-lib";
import { blocks } from "./layout";
import { dropWeakest, type Resume } from "./plan";

const PAGE = [612, 792] as const; // US Letter
const MARGIN = 48;
const WIDTH = PAGE[0] - 2 * MARGIN;
const SIZES = [10.5, 10, 9.5];
const PLAIN: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "≈": "~", "−": "-", " ": " ", "\t": " " };

export interface Pdf {
  bytes: Uint8Array;
  pages: number;
  replaced: string[]; // characters the built-in font couldn't write
}

/** Writes the resume with the built-in Helvetica, so the text stays selectable and readable by parsers. */
export async function toPdf(resume: Resume, size = SIZES[0]): Promise<Pdf> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const replaced = new Set<string>();

  const writable = (c: string) => {
    try {
      regular.encodeText(c);
      return true;
    } catch {
      return false;
    }
  };
  const clean = (text: string) =>
    [...text]
      .map((c) => {
        if (PLAIN[c]) return PLAIN[c];
        if (writable(c)) return c;
        const base = c.normalize("NFKD").replace(/\p{M}/gu, "");
        replaced.add(c);
        return base && [...base].every(writable) ? base : "?";
      })
      .join("");

  const wrap = (text: string, font: PDFFont, points: number, width: number) => {
    const lines: string[] = [];
    let line = "";
    for (let word of text.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(joined, points) <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      // A single word wider than the page, such as a long link, is cut.
      while (font.widthOfTextAtSize(word, points) > width) {
        let n = word.length - 1;
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), points) > width) n -= 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    return line ? [...lines, line] : lines;
  };

  let page = doc.addPage([...PAGE]);
  let y = PAGE[1] - MARGIN;
  const room = (height: number) => {
    if (y - height >= MARGIN) return;
    page = doc.addPage([...PAGE]);
    y = PAGE[1] - MARGIN;
  };
  const write = (text: string, font: PDFFont, points: number, x = MARGIN) => {
    room(points * 1.3);
    y -= points * 1.3;
    page.drawText(text, { x, y, size: points, font });
  };

  for (const block of blocks(resume)) {
    const text = clean(block.text);
    if (block.type === "name") for (const l of wrap(text, bold, size + 6, WIDTH)) write(l, bold, size + 6);
    else if (block.type === "heading") {
      y -= size * 0.6;
      room(size * 3);
      write(text.toUpperCase(), bold, size + 0.5);
      page.drawLine({ start: { x: MARGIN, y: y - 3 }, end: { x: PAGE[0] - MARGIN, y: y - 3 }, thickness: 0.5, color: rgb(0.6, 0.6, 0.6) });
      y -= 3;
    } else if (block.type === "entry") {
      const right = clean(block.right);
      const space = right ? regular.widthOfTextAtSize(right, size) + 30 : 0;
      y -= 2;
      wrap(text, bold, size, WIDTH - space).forEach((l, i) => {
        write(l, bold, size);
        if (i === 0 && right) page.drawText(right, { x: PAGE[0] - MARGIN - regular.widthOfTextAtSize(right, size), y, size, font: regular });
      });
    } else if (block.type === "bullet") {
      wrap(text, regular, size, WIDTH - 14).forEach((l, i) => {
        write(l, regular, size, MARGIN + 14);
        if (i === 0) page.drawText("•", { x: MARGIN + 3, y, size, font: regular });
      });
    } else for (const l of wrap(text, regular, size, WIDTH)) write(l, regular, size);
  }
  return { bytes: await doc.save(), pages: doc.getPageCount(), replaced: [...replaced] };
}

/** The same lines in the largest type that fits one page, or the smallest if none does. */
export async function shrinkToFit(resume: Resume): Promise<{ pdf: Pdf; size: number }> {
  let pdf = await toPdf(resume);
  let size = SIZES[0];
  for (const smaller of SIZES.slice(1)) {
    if (pdf.pages === 1) break;
    pdf = await toPdf(resume, (size = smaller));
  }
  return { pdf, size };
}

/** Shrinks the type a little, then leaves out the least relevant lines, until the resume fits one page. */
export async function fitOnePage(resume: Resume): Promise<{ resume: Resume; pdf: Pdf; size: number; dropped: number }> {
  const shrunk = await shrinkToFit(resume);
  const { size } = shrunk;
  let { pdf } = shrunk;
  let fitted = resume;
  let dropped = 0;
  while (pdf.pages > 1) {
    const next = dropWeakest(fitted);
    if (!next) break;
    fitted = next;
    dropped += 1;
    pdf = await toPdf(fitted, size);
  }
  return { resume: fitted, pdf, size, dropped };
}

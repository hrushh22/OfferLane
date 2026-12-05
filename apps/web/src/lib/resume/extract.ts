import { sectionOf, type Line } from "./parse";

interface TextPiece {
  str: string;
  transform: number[];
  width: number;
}

/** Rebuilds reading-order lines from positioned PDF text (single-column layouts). */
export function groupLines(pieces: TextPiece[]): Line[] {
  const rows: { y: number; pieces: TextPiece[] }[] = [];
  for (const piece of pieces.filter((p) => p.str.trim())) {
    const y = piece.transform[5];
    const row = rows.find((r) => Math.abs(r.y - y) < 2.5);
    if (row) row.pieces.push(piece);
    else rows.push({ y, pieces: [piece] });
  }
  const margin = Math.min(...rows.flatMap((r) => r.pieces.map((p) => p.transform[4])));
  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => {
      let text = "";
      let right: number | undefined;
      for (const p of row.pieces.sort((a, b) => a.transform[4] - b.transform[4])) {
        const gap = right === undefined ? 0 : p.transform[4] - right;
        // A wide gap usually separates a title from a right-aligned date.
        text += (gap > 24 ? " | " : gap > 1 ? " " : "") + p.str;
        right = p.transform[4] + p.width;
      }
      text = text.replace(/\s+/g, " ").trim();
      // Many PDFs draw bullet marks as shapes, so an indented line that starts a sentence counts as a bullet.
      const indent = row.pieces[0].transform[4] - margin;
      return indent > 8 && indent < 80 && /^[A-Z0-9]/.test(text) && !sectionOf(text) ? { text, bullet: true } : { text };
    });
}

type PdfLibrary = Pick<typeof import("pdfjs-dist"), "getDocument">;

export async function readPdf(pdfjs: PdfLibrary, data: ArrayBuffer | Uint8Array): Promise<Line[]> {
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const lines: Line[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n += 1) {
      const content = await (await doc.getPage(n)).getTextContent();
      lines.push(...groupLines(content.items.filter((i) => "str" in i) as TextPiece[]));
    }
  } finally {
    await task.destroy();
  }
  return lines;
}

export async function pdfLines(data: ArrayBuffer): Promise<Line[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return readPdf(pdfjs, data);
}

export function htmlLines(html: string): Line[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,tr")]
    .filter((el) => !el.parentElement?.closest("li,tr"))
    .flatMap((el) => {
      el.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      const cells = el.tagName === "TR" ? [...el.children].map((c) => c.textContent ?? "").join(" | ") : (el.textContent ?? "");
      return cells.split("\n").map((text) => ({ text: text.replace(/\t+/g, " | ").trim(), bullet: el.tagName === "LI" }));
    })
    .filter((l) => l.text);
}

export async function docxLines(data: ArrayBuffer): Promise<Line[]> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: data });
  return htmlLines(value);
}

export const textLines = (text: string): Line[] => text.split(/\r?\n/).map((t) => ({ text: t }));

export async function fileLines(file: File): Promise<Line[]> {
  const name = file.name.toLowerCase();
  if (file.size > 5_000_000) throw new Error("That file is larger than 5 MB.");
  if (name.endsWith(".pdf")) return pdfLines(await file.arrayBuffer());
  if (name.endsWith(".docx")) return docxLines(await file.arrayBuffer());
  if (name.endsWith(".txt") || name.endsWith(".md")) return textLines(await file.text());
  throw new Error("Use a PDF, Word (.docx) or text file.");
}

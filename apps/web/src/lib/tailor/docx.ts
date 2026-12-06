import { blocks } from "./layout";
import type { Resume } from "./plan";

export async function toDocx(resume: Resume): Promise<Blob> {
  const { Document, HeadingLevel, Packer, Paragraph, TabStopType, TextRun } = await import("docx");
  const children = blocks(resume).map((b) => {
    if (b.type === "name") return new Paragraph({ heading: HeadingLevel.TITLE, text: b.text });
    if (b.type === "heading") return new Paragraph({ heading: HeadingLevel.HEADING_2, text: b.text });
    if (b.type === "bullet") return new Paragraph({ text: b.text, bullet: { level: 0 } });
    if (b.type === "entry")
      return new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 10080 }],
        children: [new TextRun({ text: b.text, bold: true }), new TextRun(b.right ? `\t${b.right}` : "")],
      });
    return new Paragraph(b.text);
  });
  const page = { size: { width: 12240, height: 15840 }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } };
  const styles = { default: { document: { run: { font: "Calibri", size: 20 } } } };
  return Packer.toBlob(new Document({ styles, sections: [{ properties: { page }, children }] }));
}

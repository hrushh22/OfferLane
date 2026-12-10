/** Tab and auto-indent behaviour, as a replacement of text[from, to] followed by a new selection. */
export interface Edit {
  from: number;
  to: number;
  insert: string;
  start: number;
  end: number;
}

export function keyEdit(text: string, start: number, end: number, key: string, shift: boolean, unit: string): Edit | null {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  if (key === "Enter") {
    const before = text.slice(lineStart, start);
    const base = /^[ \t]*/.exec(before)![0];
    const last = before.trimEnd().slice(-1);
    const opens = last !== "" && "{[(:".includes(last);
    const insert = "\n" + base + (opens ? unit : "");
    const caret = start + insert.length;
    const closes = opens && last !== ":" && "}])".includes(text[end] || " ");
    return { from: start, to: end, insert: closes ? `${insert}\n${base}` : insert, start: caret, end: caret };
  }
  if (key !== "Tab") return null;
  if (!shift && !text.slice(start, end).includes("\n")) {
    const insert = " ".repeat(unit.length - ((start - lineStart) % unit.length));
    return { from: start, to: end, insert, start: start + insert.length, end: start + insert.length };
  }
  // Indent or outdent every selected line.
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const nextBreak = text.indexOf("\n", last);
  const to = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, to).split("\n");
  const changed = lines.map((line) => {
    if (!shift) return unit + line;
    return line.slice(Math.min(unit.length, /^ */.exec(line)![0].length));
  });
  const insert = changed.join("\n");
  const firstDelta = changed[0]!.length - lines[0]!.length;
  const newStart = Math.max(lineStart, start + firstDelta);
  const newEnd = Math.max(newStart, end + insert.length - (to - lineStart));
  return { from: lineStart, to, insert, start: newStart, end: newEnd };
}

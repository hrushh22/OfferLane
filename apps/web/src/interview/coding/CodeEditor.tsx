import { useRef, type KeyboardEvent } from "react";
import { keyEdit } from "./editing";

interface Props {
  value: string;
  onChange: (value: string) => void;
  indent: string;
  readOnly?: boolean;
}

export function CodeEditor({ value, onChange, indent, readOnly }: Props) {
  const gutter = useRef<HTMLPreElement>(null);
  const escaped = useRef(false);
  const lines = value.split("\n").length;

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      escaped.current = true;
      return;
    }
    // Escape then Tab moves focus out of the editor, for keyboard users.
    const leaving = escaped.current && e.key === "Tab";
    if (e.key !== "Shift") escaped.current = false;
    if (leaving || readOnly || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    const area = e.currentTarget;
    const edit = keyEdit(value, area.selectionStart, area.selectionEnd, e.key, e.shiftKey, indent);
    if (!edit) return;
    e.preventDefault();
    area.setSelectionRange(edit.from, edit.to);
    // insertText keeps the browser's undo history; setRangeText is the fallback.
    const inserted = edit.insert ? document.execCommand?.("insertText", false, edit.insert) : document.execCommand?.("delete");
    if (!inserted) {
      area.setRangeText(edit.insert, edit.from, edit.to);
      onChange(area.value);
    }
    area.setSelectionRange(edit.start, edit.end);
  }

  return (
    <div className="flex h-full min-h-0 bg-surface font-mono text-[13px] leading-5">
      <pre ref={gutter} aria-hidden className="m-0 select-none overflow-hidden border-r border-line px-2 py-2 text-right text-muted" style={{ font: "inherit" }}>
        {Array.from({ length: lines }, (_, i) => i + 1).join("\n") + "\n\n"}
      </pre>
      <textarea
        aria-label="Code editor. Press Escape then Tab to leave."
        className="min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent px-3 py-2 text-text outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        readOnly={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
      />
    </div>
  );
}

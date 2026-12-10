import { useLiveQuery } from "dexie-react-hooks";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import type { Vault } from "../lib/vault/db";

const QUIET = "border border-line bg-surface text-text";

export function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  Object.assign(document.createElement("a"), { href: url, download: "interview-report.txt" }).click();
  URL.revokeObjectURL(url);
}

/** Earlier practice interviews, newest first. */
export function History({ vault }: { vault: Vault }) {
  const saved = useLiveQuery(() => vault.interviews.orderBy("at").reverse().toArray(), [vault]);
  if (!saved?.length) return null;
  return (
    <Card className="space-y-2 text-sm md:col-span-2">
      <h2 className="text-base font-semibold">Past interviews</h2>
      <p className="text-muted">Your answers and feedback, kept only in this browser.</p>
      {saved.map((i) => (
        <details key={i.id} className="rounded-lg border border-line px-3 py-2">
          <summary className="cursor-pointer font-medium">
            {new Date(i.at).toLocaleString()} · {i.title} · {i.score} of 5
          </summary>
          <pre className="mt-2 max-h-96 overflow-auto font-sans whitespace-pre-wrap text-muted">{i.text}</pre>
          <div className="mt-2 flex gap-2">
            <Button onClick={() => download(i.text)}>Download</Button>
            <Button className={QUIET} onClick={() => window.confirm("Delete this interview?") && void vault.interviews.delete(i.id)}>
              Delete
            </Button>
          </div>
        </details>
      ))}
    </Card>
  );
}

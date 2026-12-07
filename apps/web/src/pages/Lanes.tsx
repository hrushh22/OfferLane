import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { fileLines } from "../lib/resume/extract";
import { exportBackup, importBackup } from "../lib/vault/backup";
import type { Vault } from "../lib/vault/db";
import { search } from "../lib/search/bm25";
import { addToLane, deleteLane, ingest, removeFromLane } from "../lib/vault/ingest";
import { Imports } from "./Imports";
import { LaneSettings } from "./LaneSettings";

const kinds = ["summary", "experience", "project", "education", "publication", "skill", "award", "other"] as const;

export function Lanes({ vault }: { vault: Vault }) {
  const lanes = useLiveQuery(() => vault.lanes.orderBy("name").toArray(), [vault]);
  const [chosen, setChosen] = useState("");
  const lane = lanes?.find((l) => l.id === chosen) ?? lanes?.[0];
  const items = useLiveQuery(async () => (lane ? (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined) : []), [vault, lane]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [query, setQuery] = useState("");
  const shown = query.trim() && items ? search(items, query).map((r) => r.item) : items;

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("Working…");
    try {
      setMessage(await task());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const addFiles = (files: File[]) =>
    run(async () => {
      for (const file of files) setChosen((await ingest(vault, file.name, await fileLines(file))).id);
      return `Added ${files.length} resume${files.length === 1 ? "" : "s"}. Please check what was read.`;
    });

  const download = () =>
    run(async () => {
      const url = URL.createObjectURL(new Blob([await exportBackup(vault, passphrase)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "offerlane-backup.json" }).click();
      URL.revokeObjectURL(url);
      return "Backup downloaded. Without the passphrase it cannot be opened.";
    });

  return (
    <section aria-label="Lanes" className="space-y-4">
      <Card className="space-y-3">
        {lanes && lanes.length > 0 && (
          <>
            <h2 className="font-medium">Your resumes ({lanes.length})</h2>
            <ul className="divide-y divide-line rounded-lg border border-line" aria-label="Your resumes">
              {lanes.map((l) => (
                <li key={l.id} className="flex items-center gap-2 p-1.5">
                  <button
                    type="button"
                    aria-pressed={l.id === lane?.id}
                    onClick={() => setChosen(l.id)}
                    className="min-w-0 flex-1 truncate rounded-md px-3 py-1.5 text-left text-sm aria-pressed:bg-accent aria-pressed:text-accent-text"
                  >
                    {l.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${l.name}`}
                    onClick={() => window.confirm(`Delete the resume "${l.name}"?`) && void run(async () => (await deleteLane(vault, l.id), `Deleted ${l.name}.`))}
                    disabled={busy}
                    className="rounded-md border border-line px-3 py-1.5 text-sm text-muted hover:text-text disabled:opacity-50"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <label className="block text-sm font-medium">
          {lanes?.length ? "Add another resume (PDF, Word or text)." : "Add resumes (PDF, Word or text). Each one becomes a lane."}
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            disabled={busy}
            className="mt-2 block w-full text-sm text-muted"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) void addFiles(files);
            }}
          />
        </label>
        <p className="text-xs text-muted">Files are read in your browser and stay on this device.</p>
        <p role="status" className="text-sm text-muted">{message}</p>
      </Card>

      {lanes && lanes.length > 0 && (
        <>
          {lane && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-medium">{lane.name}</h2>
                <Badge>{lane.baseDocument}</Badge>
              </div>
              <LaneSettings key={lane.id} vault={vault} lane={lane} />
              <input
                type="search"
                aria-label="Search this lane"
                placeholder="Search this lane, for example: latency Postgres"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm"
              />
              {query.trim() && shown?.length === 0 && <p className="text-sm text-muted">Nothing in this lane mentions that.</p>}
              {kinds.map((kind) => {
                const group = shown?.filter((i) => i.kind === kind) ?? [];
                if (group.length === 0) return null;
                return (
                  <div key={kind}>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{kind}</h3>
                    <ul className={kind === "skill" ? "mt-2 flex flex-wrap gap-1.5" : "mt-2 space-y-2"}>
                      {group.map((item) =>
                        kind === "skill" ? (
                          <li key={item.id}>
                            <Badge>
                              {item.text}
                              <button type="button" className="ml-1.5" aria-label={`Remove ${item.text}`} onClick={() => void removeFromLane(vault, lane.id, item.id)}>×</button>
                            </Badge>
                          </li>
                        ) : (
                          <li key={item.id} className="text-sm">
                            <p>{item.text}</p>
                            <p className="text-xs text-muted">
                              {[item.title, item.organisation, [item.start, item.end].filter(Boolean).join(" to ")].filter(Boolean).join(" · ")}
                              {" · "}source: {item.sources.map((s) => `${s.document}, line ${s.line + 1}`)[0]}
                              {item.sources.length > 1 && ` and ${item.sources.length - 1} more`}
                              {" · "}
                              <button type="button" className="underline" aria-label={`Remove: ${item.text}`} onClick={() => void removeFromLane(vault, lane.id, item.id)}>remove</button>
                            </p>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                );
              })}
            </Card>
          )}
        </>
      )}

      {lane && (
        <Imports
          busy={busy}
          onImport={(source, read) =>
            void run(async () => `Added ${await addToLane(vault, lane.id, source, await read())} new facts from ${source}. Please check them.`)
          }
        />
      )}

      <Card className="space-y-2">
        <h2 className="text-sm font-medium">Encrypted backup</h2>
        <p className="text-sm text-muted">Save a locked copy of everything, so you never lose it.</p>
        <details className="rounded-lg border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">What is this, and why would I use it?</summary>
          <div className="mt-2 space-y-2 text-muted">
            <p>
              OfferLane has no accounts and no server. Your resumes, your lanes, your Good fit / Not for me ratings
              and your tracker live only in this browser, on this computer.
            </p>
            <p>
              That keeps them private, but they are lost if you clear your browser data, use a private window, or move
              to another computer or browser. A backup is one file you keep, so you can bring everything back.
            </p>
            <p className="font-medium text-text">To make a backup</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Type a passphrase of 8 or more characters. It works like a password for the file.</li>
              <li>Click Download. A file called offerlane-backup.json is saved.</li>
              <li>Keep the file somewhere safe, such as Google Drive or an email to yourself.</li>
            </ol>
            <p className="font-medium text-text">To bring it back</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open OfferLane on the new computer or browser.</li>
              <li>Type the same passphrase first, then choose the file next to Restore.</li>
            </ol>
            <p>
              The file is locked with your passphrase, so nobody can read it without it, not even us. Write the
              passphrase down: if you forget it, the backup cannot be opened. Make a new backup after big changes,
              such as adding a resume or updating your tracker.
            </p>
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            aria-label="Backup passphrase"
            placeholder="Passphrase (8 or more characters)"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            className="min-w-60 rounded-lg border border-line bg-bg px-3 py-2 text-sm"
          />
          <Button onClick={download} disabled={busy || passphrase.length < 8}>Download</Button>
          <label className="text-sm text-muted">
            Restore:{" "}
            <input
              type="file"
              accept=".json"
              aria-label="Restore a backup file"
              disabled={busy || !passphrase}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run(async () => (await importBackup(vault, await file.text(), passphrase), "Backup restored."));
              }}
            />
          </label>
        </div>
      </Card>
    </section>
  );
}

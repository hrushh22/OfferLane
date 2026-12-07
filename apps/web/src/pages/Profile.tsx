import type { Lane, VaultItem } from "@offerlane/schema";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { fromBibtex } from "../lib/import/bibtex";
import { fromGithub } from "../lib/import/github";
import { fromLinkedinZip } from "../lib/import/linkedin";
import { fromOrcid } from "../lib/import/orcid";
import { fileLines } from "../lib/resume/extract";
import { exportBackup, importBackup } from "../lib/vault/backup";
import type { Vault } from "../lib/vault/db";
import { deleteLane, ingest, removeFromLane } from "../lib/vault/ingest";
import { addToProfile, getProfile, removeFromProfile, saveProfile } from "../lib/vault/profile";

const kinds = ["summary", "experience", "project", "education", "publication", "skill", "award", "other"] as const;
const input = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm";
const small = "rounded-md border border-line px-3 py-1.5 text-sm text-muted hover:text-text disabled:opacity-50";

type TextKey = "name" | "email" | "phone" | "city" | "linkedin" | "github" | "portfolio" | "scholar" | "orcid" | "notes";
type ListKey = "otherLinks" | "locations";

/** Facts grouped by kind, each with where it came from and a remove button. */
function Facts({ items, onRemove }: { items: VaultItem[]; onRemove: (id: string) => void }) {
  return (
    <div className="space-y-3">
      {kinds.map((kind) => {
        const group = items.filter((i) => i.kind === kind);
        if (group.length === 0) return null;
        return (
          <div key={kind}>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{kind}</h4>
            <ul className={kind === "skill" ? "mt-2 flex flex-wrap gap-1.5" : "mt-2 space-y-2"}>
              {group.map((item) =>
                kind === "skill" ? (
                  <li key={item.id}>
                    <Badge>
                      {item.text}
                      <button type="button" className="ml-1.5" aria-label={`Remove ${item.text}`} onClick={() => onRemove(item.id)}>×</button>
                    </Badge>
                  </li>
                ) : (
                  <li key={item.id} className="text-sm">
                    <p>{item.text}</p>
                    <p className="text-xs text-muted">
                      {[item.title, item.organisation, [item.start, item.end].filter(Boolean).join(" to ")].filter(Boolean).join(" · ")}
                      {" · "}from {item.sources.map((s) => `${s.document}, line ${s.line + 1}`)[0]}
                      {" · "}
                      <button type="button" className="underline" aria-label={`Remove: ${item.text}`} onClick={() => onRemove(item.id)}>remove</button>
                    </p>
                  </li>
                ),
              )}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function ResumeRow({ vault, lane, busy, run }: { vault: Vault; lane: Lane; busy: boolean; run: (task: () => Promise<string>) => void }) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const items = useLiveQuery(async () => (open ? (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined) : []), [vault, lane, open]);
  const rename = (value: string) => {
    setRenaming(false);
    if (value.trim() && value.trim() !== lane.name) void vault.lanes.update(lane.id, { name: value.trim() });
  };
  return (
    <li className="p-3">
      <div className="flex flex-wrap items-center gap-2">
        {renaming ? (
          <input
            autoFocus
            aria-label={`New name for ${lane.name}`}
            defaultValue={lane.name}
            className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 text-sm"
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") rename(e.currentTarget.value);
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{lane.name}</p>
            <p className="truncate text-xs text-muted">
              {lane.baseDocument} · {lane.itemIds.length} facts read{lane.targetTitles.length > 0 && ` · ${lane.targetTitles.join(", ")}`}
            </p>
          </div>
        )}
        <button type="button" className={small} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "View"}</button>
        <button type="button" className={small} onClick={() => setRenaming(true)}>Rename</button>
        <button
          type="button"
          className={small}
          aria-label={`Delete ${lane.name}`}
          disabled={busy}
          onClick={() => window.confirm(`Delete the resume "${lane.name}"?`) && run(async () => (await deleteLane(vault, lane.id), `Deleted ${lane.name}.`))}
        >
          Delete
        </button>
      </div>
      {open && items && (
        <div className="mt-3 rounded-lg bg-bg p-3">
          <p className="mb-2 text-xs text-muted">What we read from this resume. Remove anything that was read wrongly.</p>
          <Facts items={items} onRemove={(id) => void removeFromLane(vault, lane.id, id)} />
        </div>
      )}
    </li>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Profile({ vault }: { vault: Vault }) {
  const lanes = useLiveQuery(() => vault.lanes.orderBy("name").toArray(), [vault]);
  const profile = useLiveQuery(() => getProfile(vault), [vault]);
  const imported = useLiveQuery(async () => (profile ? (await vault.items.bulkGet(profile.itemIds)).filter((i) => i !== undefined) : []), [vault, profile]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [ticks, setTicks] = useState<Partial<Record<"needsSponsorship" | "remote", boolean>>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [passphrase, setPassphrase] = useState("");

  function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("Working…");
    void task()
      .then(setMessage, (error: unknown) => setMessage(error instanceof Error ? error.message : "Something went wrong."))
      .finally(() => setBusy(false));
  }

  // Each field shows what you are typing, and saves when you leave it.
  const forget = (key: string) =>
    setDraft((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });
  const typing = (key: string) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const text = (key: TextKey) => ({
    value: draft[key] ?? profile?.[key] ?? "",
    onChange: typing(key),
    onBlur: () => {
      if (draft[key] !== undefined) void saveProfile(vault, { [key]: draft[key].trim() }).then(() => forget(key));
    },
  });
  const list = (key: ListKey, split: RegExp, join: string) => ({
    value: draft[key] ?? profile?.[key].join(join) ?? "",
    onChange: typing(key),
    onBlur: () => {
      const values = draft[key]?.split(split).map((v) => v.trim()).filter(Boolean);
      if (values) void saveProfile(vault, { [key]: values }).then(() => forget(key));
    },
  });
  // A checkbox shows your click at once and saves in the background.
  const tick = (key: "needsSponsorship" | "remote") => ({
    type: "checkbox" as const,
    checked: ticks[key] ?? profile?.[key] ?? false,
    onChange: (e: { target: { checked: boolean } }) => {
      const on = e.target.checked;
      setTicks((t) => ({ ...t, [key]: on }));
      void saveProfile(vault, { [key]: on });
    },
  });
  const value = (key: "github" | "orcid") => (draft[key] ?? profile?.[key] ?? "").trim();
  const importFile = (source: string, read: (f: File) => Promise<Parameters<typeof addToProfile>[2]>) => (e: { target: HTMLInputElement }) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (chosen) run(async () => `Added ${await addToProfile(vault, source, await read(chosen))} facts from ${source}.`);
  };

  const addFiles = (files: File[]) =>
    run(async () => {
      for (const file of files) await ingest(vault, file.name, await fileLines(file));
      return `Added ${files.length} resume${files.length === 1 ? "" : "s"}. Open View to check what was read.`;
    });

  const download = () =>
    run(async () => {
      const url = URL.createObjectURL(new Blob([await exportBackup(vault, passphrase)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "offerlane-backup.json" }).click();
      URL.revokeObjectURL(url);
      return "Backup downloaded. Without the passphrase it cannot be opened.";
    });

  return (
    <section aria-label="Profile" className="space-y-4">
      <Card className="space-y-3">
        <div>
          <h2 className="font-medium">Your resumes{lanes?.length ? ` (${lanes.length})` : ""}</h2>
          <p className="text-sm text-muted">Upload every version you use, for example one for ML roles and one for software roles.</p>
        </div>
        {lanes && lanes.length > 0 && (
          <ul className="divide-y divide-line rounded-lg border border-line" aria-label="Your resumes">
            {lanes.map((l) => (
              <ResumeRow key={l.id} vault={vault} lane={l} busy={busy} run={run} />
            ))}
          </ul>
        )}
        <label className="block text-sm font-medium">
          {lanes?.length ? "Add another resume (PDF, Word or text)" : "Add resumes (PDF, Word or text)"}
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            disabled={busy}
            className="mt-2 block w-full text-sm text-muted"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) addFiles(files);
            }}
          />
        </label>
        <p className="text-xs text-muted">Files are read in your browser and stay on this device.</p>
        <p role="status" className="text-sm text-muted">{message}</p>
      </Card>

      {profile && (
        <Card className="space-y-5">
          <div>
            <h2 className="font-medium">Your links and info</h2>
            <p className="text-sm text-muted">
              Tailor uses all of this, even what is on none of your resumes. Fields fill in from your first resume where we can find them. Everything saves as you go.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name"><input className={input} autoComplete="name" {...text("name")} /></Field>
            <Field label="Email"><input className={input} type="email" autoComplete="email" {...text("email")} /></Field>
            <Field label="Phone"><input className={input} type="tel" autoComplete="tel" {...text("phone")} /></Field>
            <Field label="City"><input className={input} placeholder="San Diego, CA" {...text("city")} /></Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="LinkedIn" hint="To bring your LinkedIn details in, upload the ZIP from LinkedIn's “Get a copy of your data” below.">
              <input className={input} placeholder="linkedin.com/in/you" {...text("linkedin")} />
            </Field>
            <Field label="GitHub">
              <div className="flex gap-2">
                <input className={input} placeholder="github.com/you" {...text("github")} />
                <Button className="shrink-0 whitespace-nowrap" disabled={busy || !value("github")} onClick={() => run(async () => `Added ${await addToProfile(vault, "GitHub", await fromGithub(value("github")))} projects from GitHub.`)}>
                  Import projects
                </Button>
              </div>
            </Field>
            <Field label="Portfolio or website"><input className={input} placeholder="https://you.dev" {...text("portfolio")} /></Field>
            <Field label="Google Scholar" hint="Scholar can't be read automatically. Use Scholar's “Export BibTeX” and upload the file below.">
              <input className={input} placeholder="scholar.google.com/citations?user=…" {...text("scholar")} />
            </Field>
            <Field label="ORCID">
              <div className="flex gap-2">
                <input className={input} placeholder="0000-0000-0000-0000" {...text("orcid")} />
                <Button className="shrink-0 whitespace-nowrap" disabled={busy || !value("orcid")} onClick={() => run(async () => `Added ${await addToProfile(vault, "ORCID", await fromOrcid(value("orcid")))} publications from ORCID.`)}>
                  Import papers
                </Button>
              </div>
            </Field>
            <Field label="Other links, one per line" hint="Papers, demos, Kaggle, blog, anything.">
              <textarea className={input} rows={2} {...list("otherLinks", /\n/, "\n")} />
            </Field>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <label>
              Publications (BibTeX file):{" "}
              <input type="file" accept=".bib,.txt" disabled={busy} onChange={importFile("BibTeX", async (f) => fromBibtex(await f.text()))} />
            </label>
            <label>
              LinkedIn data (ZIP):{" "}
              <input type="file" accept=".zip" disabled={busy} onChange={importFile("LinkedIn export", async (f) => fromLinkedinZip(await f.arrayBuffer()))} />
            </label>
          </div>

          {imported && imported.length > 0 && (
            <details className="rounded-lg border border-line px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium">Facts imported from your links ({imported.length})</summary>
              <div className="mt-3">
                <Facts items={imported} onRemove={(id) => void removeFromProfile(vault, id)} />
              </div>
            </details>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Job preferences</h3>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input {...tick("needsSponsorship")} /> I need visa sponsorship
              </label>
              <label className="flex items-center gap-2">
                <input {...tick("remote")} /> Remote is fine
              </label>
            </div>
            <Field label="Where you want to work, separated by semicolons">
              <input className={input} placeholder="United States; Remote" {...list("locations", /;/, "; ")} />
            </Field>
          </div>

          <Field label="Anything else about you" hint="Extra projects, awards, coursework, numbers you're proud of, stories. Write it any way you like.">
            <textarea className={input} rows={5} {...text("notes")} />
          </Field>
        </Card>
      )}

      <Card className="space-y-2">
        <h2 className="text-sm font-medium">Encrypted backup</h2>
        <p className="text-sm text-muted">Save a locked copy of everything, so you never lose it.</p>
        <details className="rounded-lg border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">What is this, and why would I use it?</summary>
          <div className="mt-2 space-y-2 text-muted">
            <p>
              OfferLane has no accounts and no server. Your resumes, your links and info, your Good fit / Not for me ratings and your tracker live only in this
              browser, on this computer.
            </p>
            <p>
              That keeps them private, but they are lost if you clear your browser data, use a private window, or move to another computer or browser. A backup is one
              file you keep, so you can bring everything back.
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
              The file is locked with your passphrase, so nobody can read it without it, not even us. Write the passphrase down: if you forget it, the backup cannot be
              opened. Make a new backup after big changes, such as adding a resume or updating your tracker.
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
                if (file) run(async () => (await importBackup(vault, await file.text(), passphrase), setDraft({}), setTicks({}), "Backup restored."));
              }}
            />
          </label>
        </div>
      </Card>
    </section>
  );
}

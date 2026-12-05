import { useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { fromBibtex } from "../lib/import/bibtex";
import { fromGithub } from "../lib/import/github";
import { fromLinkedinZip } from "../lib/import/linkedin";
import { fromOrcid } from "../lib/import/orcid";
import type { Draft } from "../lib/resume/parse";

const field = "min-w-60 rounded-lg border border-line bg-bg px-3 py-2 text-sm";

export function Imports({ busy, onImport }: { busy: boolean; onImport: (source: string, read: () => Promise<Draft[]>) => void }) {
  const [github, setGithub] = useState("");
  const [orcid, setOrcid] = useState("");

  const file = (label: string, accept: string, source: string, read: (f: File) => Promise<Draft[]>) => (
    <label className="block text-sm text-muted">
      {label}{" "}
      <input
        type="file"
        accept={accept}
        disabled={busy}
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (chosen) onImport(source, () => read(chosen));
        }}
      />
    </label>
  );

  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-medium">Add facts to this lane from elsewhere</h2>
      <div className="flex flex-wrap gap-2">
        <input className={field} aria-label="GitHub user" placeholder="GitHub user or link" value={github} onChange={(e) => setGithub(e.target.value)} />
        <Button disabled={busy || !github.trim()} onClick={() => onImport("GitHub", () => fromGithub(github))}>Import projects</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={field} aria-label="ORCID iD" placeholder="ORCID iD" value={orcid} onChange={(e) => setOrcid(e.target.value)} />
        <Button disabled={busy || !orcid.trim()} onClick={() => onImport("ORCID", () => fromOrcid(orcid))}>Import publications</Button>
      </div>
      {file("BibTeX export (Google Scholar):", ".bib,.txt", "BibTeX", async (f) => fromBibtex(await f.text()))}
      {file("LinkedIn data export (zip):", ".zip", "LinkedIn export", async (f) => fromLinkedinZip(await f.arrayBuffer()))}
      <p className="text-xs text-muted">GitHub and ORCID are asked directly by your browser. Files stay on this device.</p>
    </Card>
  );
}

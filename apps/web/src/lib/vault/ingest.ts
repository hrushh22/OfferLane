import type { Lane, VaultItem } from "@offerlane/schema";
import type { Line } from "../resume/parse";
import { parseResume, type Draft } from "../resume/parse";
import type { Vault } from "./db";

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();

/** Two drafts are the same fact when their kind, organisation and wording match, ignoring case and punctuation. */
export function itemId(draft: Pick<Draft, "kind" | "organisation" | "text">): string {
  const key = [draft.kind, draft.kind === "skill" ? "" : norm(draft.organisation), norm(draft.text)].join("|");
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < key.length; i += 1) {
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995);
  }
  return `${draft.kind}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export const laneName = (file: string) => file.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s*\b(resume|cv)\b\s*/gi, " ").trim() || "Resume";

/** Adds one resume to the vault, merging duplicate facts, and creates or refreshes its lane. */
export async function ingest(vault: Vault, document: string, lines: Line[], name = laneName(document)): Promise<Lane> {
  const parsed = parseResume(lines);
  if (parsed.items.length === 0) throw new Error(`No resume sections found in ${document}. A scanned image has no text to read.`);
  return vault.transaction("rw", vault.documents, vault.items, vault.lanes, async () => {
    await vault.documents.put({ name: document, lines: lines.map((l) => l.text) });
    const ids: string[] = [];
    for (const { line, ...draft } of parsed.items) {
      const id = itemId(draft);
      const known = await vault.items.get(id);
      const sources = (known?.sources ?? []).filter((s) => s.document !== document || s.line !== line);
      const item: VaultItem = { ...(known ?? { ...draft, id, needsReview: false }), sources: [...sources, { document, line }] };
      await vault.items.put(item);
      if (!ids.includes(id)) ids.push(id);
    }
    const existing = await vault.lanes.where("name").equals(name).first();
    const lane: Lane = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      baseDocument: document,
      targetTitles: existing?.targetTitles ?? [name],
      itemIds: ids,
      rules: existing?.rules ?? ["One page", "Never change job titles"],
      filters: existing?.filters ?? { locations: ["United States"], remote: true, needsSponsorship: false, newGrad: false },
    };
    await vault.lanes.put(lane);
    return lane;
  });
}

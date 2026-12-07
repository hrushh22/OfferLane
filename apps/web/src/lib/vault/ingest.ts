import type { Lane, VaultItem } from "@offerlane/schema";
import type { Line } from "../resume/parse";
import { parseResume, type Draft } from "../resume/parse";
import type { Vault } from "./db";
import { fillBlanks, getProfile, guessContact, titlesFrom } from "./profile";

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

/** Stores drafts from one source, merging them into facts already known. Returns their ids. */
export async function putItems(vault: Vault, document: string, drafts: Draft[]): Promise<string[]> {
  const ids: string[] = [];
  for (const { line, ...draft } of drafts) {
    const id = itemId(draft);
    const known = await vault.items.get(id);
    const sources = (known?.sources ?? []).filter((s) => s.document !== document || s.line !== line);
    const item: VaultItem = { ...(known ?? { ...draft, id, needsReview: false }), sources: [...sources, { document, line }] };
    await vault.items.put(item);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Adds facts from a link or export to the vault and to one lane. */
export async function addToLane(vault: Vault, laneId: string, document: string, drafts: Draft[]): Promise<number> {
  if (drafts.length === 0) throw new Error("Nothing to import was found.");
  return vault.transaction("rw", vault.documents, vault.items, vault.lanes, async () => {
    const lane = await vault.lanes.get(laneId);
    if (!lane) throw new Error("Choose a lane first.");
    await vault.documents.put({ name: document, lines: drafts.map((d) => d.text) });
    const ids = await putItems(vault, document, drafts);
    const added = ids.filter((id) => !lane.itemIds.includes(id));
    await vault.lanes.put({ ...lane, itemIds: [...lane.itemIds, ...added] });
    return added.length;
  });
}

/** Takes a fact out of a lane. The vault drops it once no lane uses it. */
export async function removeFromLane(vault: Vault, laneId: string, itemId: string): Promise<void> {
  await vault.transaction("rw", [vault.items, vault.lanes, vault.profile], async () => {
    const lane = await vault.lanes.get(laneId);
    if (!lane) return;
    await vault.lanes.put({ ...lane, itemIds: lane.itemIds.filter((id) => id !== itemId) });
    const used = (await vault.lanes.toArray()).some((l) => l.itemIds.includes(itemId)) || (await getProfile(vault)).itemIds.includes(itemId);
    if (!used) await vault.items.delete(itemId);
  });
}

/** Deletes a lane, the facts only it used, and resume text nothing refers to any more. */
export async function deleteLane(vault: Vault, laneId: string): Promise<void> {
  await vault.transaction("rw", [vault.documents, vault.items, vault.lanes, vault.profile], async () => {
    await vault.lanes.delete(laneId);
    const lanes = await vault.lanes.toArray();
    const used = new Set([...lanes.flatMap((l) => l.itemIds), ...(await getProfile(vault)).itemIds]);
    await vault.items.filter((i) => !used.has(i.id)).delete();
    const cited = new Set((await vault.items.toArray()).flatMap((i) => i.sources.map((s) => s.document)));
    for (const l of lanes) cited.add(l.baseDocument);
    await vault.documents.filter((d) => !cited.has(d.name)).delete();
  });
}

/** Adds one resume to the vault, merging duplicate facts, and creates or refreshes its lane. */
export async function ingest(vault: Vault, document: string, lines: Line[], name = laneName(document)): Promise<Lane> {
  const parsed = parseResume(lines);
  if (parsed.items.length === 0) throw new Error(`No resume sections found in ${document}. A scanned image has no text to read.`);
  return vault.transaction("rw", [vault.documents, vault.items, vault.lanes, vault.profile], async () => {
    await vault.documents.put({ name: document, lines: lines.map((l) => l.text), parsed: parsed.items });
    const ids = await putItems(vault, document, parsed.items);
    const existing = await vault.lanes.where("name").equals(name).first();
    await vault.profile.put(fillBlanks(await getProfile(vault), guessContact(lines.map((l) => l.text))));
    const items = (await vault.items.bulkGet(ids)).filter((i) => i !== undefined);
    const lane: Lane = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      baseDocument: document,
      targetTitles: existing?.targetTitles ?? titlesFrom(items),
      itemIds: ids,
      rules: existing?.rules ?? ["One page", "Never change job titles"],
      filters: existing?.filters ?? { locations: ["United States"], remote: true, needsSponsorship: false, newGrad: false },
    };
    await vault.lanes.put(lane);
    return lane;
  });
}

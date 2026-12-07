import type { VaultItem } from "@offerlane/schema";
import type { Draft } from "../resume/parse";
import { putItems } from "./ingest";
import type { Profile, Vault } from "./db";

export const emptyProfile = (): Profile => ({
  id: "me",
  name: "",
  email: "",
  phone: "",
  city: "",
  linkedin: "",
  github: "",
  portfolio: "",
  scholar: "",
  orcid: "",
  otherLinks: [],
  needsSponsorship: false,
  remote: true,
  locations: ["United States"],
  notes: "",
  itemIds: [],
});

export async function getProfile(vault: Vault): Promise<Profile> {
  return { ...emptyProfile(), ...(await vault.profile.get("me")) };
}

export async function saveProfile(vault: Vault, change: Partial<Profile>): Promise<void> {
  await vault.profile.put({ ...(await getProfile(vault)), ...change, id: "me" });
}

const find = (text: string, pattern: RegExp) => text.match(pattern)?.[0] ?? "";

/** Contact details and links found in the first lines of a resume. */
export function guessContact(lines: string[]): Partial<Profile> {
  const head = lines.slice(0, 12).join(" | ");
  const name = lines
    .slice(0, 3)
    .map((l) => l.trim())
    .find((l) => /^[\p{L}][\p{L}.'-]*(\s+[\p{L}][\p{L}.'-]*){1,3}$/u.test(l) && !/\b(resume|curriculum|vitae|cv)\b/i.test(l));
  return {
    name: name ?? "",
    email: find(head, /[\w.+-]+@[\w-]+(\.[\w-]+)+/),
    phone: find(head, /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/),
    linkedin: find(head, /(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w%-]+\/?/i),
    github: find(head, /(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/?/i),
    scholar: find(head, /(https?:\/\/)?scholar\.google\.[a-z.]+\/citations\?[^\s|,;)]+/i),
    orcid: find(head, /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/),
  };
}

/** Fills only the profile fields that are still empty. */
export function fillBlanks(profile: Profile, found: Partial<Profile>): Profile {
  const next = { ...profile };
  for (const key of ["name", "email", "phone", "linkedin", "github", "scholar", "orcid"] as const) if (!next[key] && found[key]) next[key] = found[key];
  return next;
}

const NOT_A_TITLE = /\b(summer|winter|fall|spring|intern(ship)?|co-?op|trainee|student|teaching assistant|research assistant)\b/gi;

/** The job titles a resume shows, most recent first, without intern or student words. Used to match jobs. */
export function titlesFrom(items: VaultItem[], fallback = ""): string[] {
  const seen = new Map<string, string>();
  for (const item of items) {
    if (item.kind !== "experience" || !item.title) continue;
    const title = item.title.replace(NOT_A_TITLE, " ").replace(/\s+/g, " ").replace(/^[\s,|–-]+|[\s,|–-]+$/g, "");
    if (title.length > 2 && !seen.has(title.toLowerCase())) seen.set(title.toLowerCase(), title);
  }
  const titles = [...seen.values()].slice(0, 3);
  return titles.length ? titles : fallback ? [fallback] : [];
}

/** Adds facts from a link or export to your profile, where every resume and Tailor can use them. */
export async function addToProfile(vault: Vault, source: string, drafts: Draft[]): Promise<number> {
  if (drafts.length === 0) throw new Error("Nothing to import was found.");
  return vault.transaction("rw", vault.documents, vault.items, vault.profile, async () => {
    await vault.documents.put({ name: source, lines: drafts.map((d) => d.text) });
    const ids = await putItems(vault, source, drafts);
    const profile = await getProfile(vault);
    const added = ids.filter((id) => !profile.itemIds.includes(id));
    await vault.profile.put({ ...profile, itemIds: [...profile.itemIds, ...added] });
    return added.length;
  });
}

/** Takes an imported fact out of your profile. The vault drops it once no resume uses it either. */
export async function removeFromProfile(vault: Vault, itemId: string): Promise<void> {
  await vault.transaction("rw", vault.items, vault.lanes, vault.profile, async () => {
    const profile = await getProfile(vault);
    await vault.profile.put({ ...profile, itemIds: profile.itemIds.filter((id) => id !== itemId) });
    if (!(await vault.lanes.toArray()).some((l) => l.itemIds.includes(itemId))) await vault.items.delete(itemId);
  });
}

import { laneSchema, vaultItemSchema } from "@offerlane/schema";
import { z } from "zod";
import type { Vault } from "./db";

const bullet = z.object({ id: z.string(), source: z.string(), text: z.string(), score: z.number(), include: z.boolean() });
const entry = z.object({ title: z.string(), organisation: z.string(), start: z.string(), end: z.string(), bullets: z.array(bullet) });
const resume = z.object({ header: z.array(z.string()), sections: z.array(z.object({ kind: vaultItemSchema.shape.kind, entries: z.array(entry) })) });
const tailored = z.object({ at: z.string(), text: z.string(), resume });

const contents = z.object({
  documents: z.array(
    z.object({
      name: z.string(),
      lines: z.array(z.string()),
      parsed: z.array(vaultItemSchema.pick({ kind: true, title: true, organisation: true, start: true, end: true, text: true }).extend({ line: z.number() })).optional(),
    }),
  ),
  items: z.array(vaultItemSchema),
  lanes: z.array(laneSchema),
  labels: z
    .array(z.object({ key: z.string(), laneId: z.string(), jobId: z.string(), title: z.string(), company: z.string(), features: z.array(z.number().nullable()), good: z.boolean(), at: z.string() }))
    .default([]),
  applications: z
    .array(z.object({ id: z.string(), title: z.string(), company: z.string(), url: z.string(), lane: z.string(), stage: z.enum(["saved", "applied", "interview", "offer", "closed"]), notes: z.string(), appliedAt: z.string(), updatedAt: z.string(), tailored: tailored.optional() }))
    .default([]),
  profile: z
    .array(
      z.object({
        id: z.literal("me"),
        name: z.string(),
        email: z.string(),
        phone: z.string(),
        city: z.string(),
        linkedin: z.string(),
        github: z.string(),
        portfolio: z.string(),
        scholar: z.string(),
        orcid: z.string(),
        otherLinks: z.array(z.string()),
        needsSponsorship: z.boolean(),
        remote: z.boolean(),
        locations: z.array(z.string()),
        notes: z.string(),
        itemIds: z.array(z.string()),
      }),
    )
    .default([]),
  interviews: z.array(z.object({ id: z.string(), at: z.string(), title: z.string(), score: z.number(), text: z.string() })).default([]),
});

const ITERATIONS = 600_000;
const encode = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** The whole vault as one file, encrypted with AES-256-GCM under a passphrase (PBKDF2-SHA-256). */
export async function exportBackup(vault: Vault, passphrase: string): Promise<string> {
  if (passphrase.length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  const data = { documents: await vault.documents.toArray(), items: await vault.items.toArray(), lanes: await vault.lanes.toArray(), labels: await vault.labels.toArray(), applications: await vault.applications.toArray(), profile: await vault.profile.toArray(), interviews: await vault.interviews.toArray() };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await deriveKey(passphrase, salt), new TextEncoder().encode(JSON.stringify(data)));
  return JSON.stringify({ format: "offerlane-backup", version: 1, salt: encode(salt), iv: encode(iv), data: encode(new Uint8Array(sealed)) });
}

/** Replaces the vault with the backup. Nothing changes unless the file decrypts and validates. */
export async function importBackup(vault: Vault, file: string, passphrase: string): Promise<void> {
  let data: z.infer<typeof contents>;
  try {
    const box = z.object({ format: z.literal("offerlane-backup"), version: z.literal(1), salt: z.string(), iv: z.string(), data: z.string() }).parse(JSON.parse(file));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(box.iv) }, await deriveKey(passphrase, decode(box.salt)), decode(box.data));
    data = contents.parse(JSON.parse(new TextDecoder().decode(plain)));
  } catch {
    throw new Error("Wrong passphrase, or this is not an OfferLane backup.");
  }
  await vault.transaction("rw", [vault.documents, vault.items, vault.lanes, vault.labels, vault.applications, vault.profile, vault.interviews], async () => {
    await Promise.all([vault.documents.clear(), vault.items.clear(), vault.lanes.clear(), vault.labels.clear(), vault.applications.clear(), vault.profile.clear(), vault.interviews.clear()]);
    await vault.documents.bulkPut(data.documents);
    await vault.items.bulkPut(data.items);
    await vault.lanes.bulkPut(data.lanes);
    await vault.labels.bulkPut(data.labels);
    await vault.applications.bulkPut(data.applications);
    await vault.profile.bulkPut(data.profile);
    await vault.interviews.bulkPut(data.interviews);
  });
}

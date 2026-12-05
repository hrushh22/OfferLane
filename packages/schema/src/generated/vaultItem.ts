// Generated from packages/schema/schemas. Do not edit; run `npm run generate`.
import { z } from "zod"

export const vaultItemSchema = z.object({ "id": z.string(), "kind": z.enum(["summary","experience","project","education","publication","skill","award","other"]), "title": z.string(), "organisation": z.string(), "start": z.string().describe("YYYY or YYYY-MM, empty if unknown."), "end": z.string().describe("YYYY, YYYY-MM or present, empty if unknown."), "text": z.string(), "sources": z.array(z.object({ "document": z.string(), "line": z.number().int().gte(0) }).strict()), "needsReview": z.boolean() }).strict().describe("One fact in the career vault, with where it came from.")
export type VaultItem = z.infer<typeof vaultItemSchema>

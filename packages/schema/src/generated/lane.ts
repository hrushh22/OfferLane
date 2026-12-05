// Generated from packages/schema/schemas. Do not edit; run `npm run generate`.
import { z } from "zod"

export const laneSchema = z.object({ "id": z.string(), "name": z.string().min(1), "baseDocument": z.string(), "targetTitles": z.array(z.string()), "itemIds": z.array(z.string()), "rules": z.array(z.string()), "filters": z.object({ "locations": z.array(z.string()), "remote": z.boolean(), "needsSponsorship": z.boolean(), "newGrad": z.boolean() }).strict() }).strict().describe("One resume and the way it is used to search and tailor.")
export type Lane = z.infer<typeof laneSchema>

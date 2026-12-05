// Generated from packages/schema/schemas. Do not edit; run `npm run generate`.
import { z } from "zod"

export const healthSchema = z.object({ "status": z.literal("ok"), "service": z.string(), "version": z.string(), "commit": z.string(), "uptime_seconds": z.number().gte(0) }).strict().describe("Response of GET /api/health.")
export type Health = z.infer<typeof healthSchema>

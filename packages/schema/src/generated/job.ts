// Generated from packages/schema/schemas. Do not edit; run `npm run generate`.
import { z } from "zod"

export const jobSchema = z.object({ "id": z.string(), "source": z.string(), "company": z.string(), "title": z.string(), "url": z.string(), "location": z.string(), "remote": z.boolean(), "seniority": z.enum(["intern","new-grad","junior","mid","senior","staff","manager"]), "salaryMin": z.number().int().gte(0).describe("US dollars a year; 0 if not stated."), "salaryMax": z.number().int().gte(0), "skills": z.array(z.string()), "visa": z.enum(["","restricted","no","offered"]).describe("What the ad's wording says about work permission; empty if nothing was recognised.").optional(), "snippet": z.string(), "postedAt": z.string().describe("ISO time the board reports; empty if it reports none."), "firstSeen": z.string().describe("ISO time this crawler first saw the job.") }).strict().describe("One open job in a feed shard.")
export type Job = z.infer<typeof jobSchema>

import { Dexie, type EntityTable } from "dexie";
import type { Lane, VaultItem } from "@offerlane/schema";
import type { Draft } from "../resume/parse";
import type { Resume } from "../tailor/plan";
import { emptyProfile, titlesFrom } from "./profile";

export interface ResumeDocument {
  name: string;
  lines: string[];
  parsed?: Draft[]; // the facts as this resume lays them out
}

/** Your answer on one job for one lane. */
export interface Label {
  key: string; // lane id and job id
  laneId: string;
  jobId: string;
  title: string;
  company: string;
  features: (number | null)[];
  good: boolean;
  at: string;
}

export interface Application {
  id: string; // job id from the feed, or a random id for a job added by hand
  title: string;
  company: string;
  url: string;
  lane: string; // name of the resume that was or will be sent
  stage: "saved" | "applied" | "interview" | "offer" | "closed";
  notes: string;
  appliedAt: string;
  updatedAt: string;
  tailored?: { at: string; text: string; resume: Resume }; // the version made for this job
}

/** You: contact details, links, job preferences and facts imported from your links. One row, id "me". */
export interface Profile {
  id: "me";
  name: string;
  email: string;
  phone: string;
  city: string;
  linkedin: string;
  github: string;
  portfolio: string;
  scholar: string;
  orcid: string;
  otherLinks: string[];
  needsSponsorship: boolean;
  remote: boolean;
  locations: string[];
  notes: string; // anything else, in your own words
  itemIds: string[]; // facts from GitHub, ORCID, BibTeX or LinkedIn, shared by every resume
}

/** One practice interview: what was asked, what you answered and the feedback. */
export interface SavedInterview {
  id: string;
  at: string;
  title: string; // role and company
  score: number; // out of 5
  text: string; // the full report
}

export class Vault extends Dexie {
  documents!: EntityTable<ResumeDocument, "name">;
  items!: EntityTable<VaultItem, "id">;
  lanes!: EntityTable<Lane, "id">; // one per uploaded resume
  labels!: EntityTable<Label, "key">;
  applications!: EntityTable<Application, "id">;
  profile!: EntityTable<Profile, "id">;
  interviews!: EntityTable<SavedInterview, "id">;

  constructor(name = "offerlane") {
    super(name);
    this.version(1).stores({ documents: "name", items: "id, kind", lanes: "id, name" });
    this.version(2).stores({ labels: "key, laneId" });
    this.version(3).stores({ applications: "id, stage" });
    // Facts imported into a resume move to the profile, and a resume's file name stops being its target title.
    this.version(4)
      .stores({ profile: "id" })
      .upgrade(async (tx) => {
        const lanes: Lane[] = await tx.table("lanes").toArray();
        const items: VaultItem[] = await tx.table("items").toArray();
        const bases = new Set(lanes.map((l) => l.baseDocument));
        const imported = new Set(items.filter((i) => i.sources.length > 0 && i.sources.every((s) => !bases.has(s.document))).map((i) => i.id));
        const byId = new Map(items.map((i) => [i.id, i]));
        for (const lane of lanes) {
          const own = lane.itemIds.filter((id) => !imported.has(id));
          const ownItems = own.map((id) => byId.get(id)).filter((i) => i !== undefined);
          const titles = lane.targetTitles.length === 1 && lane.targetTitles[0] === lane.name ? titlesFrom(ownItems) : lane.targetTitles;
          await tx.table("lanes").put({ ...lane, itemIds: own, targetTitles: titles });
        }
        if (imported.size > 0) await tx.table("profile").put({ ...emptyProfile(), itemIds: [...imported] });
      });
    this.version(5).stores({ interviews: "id, at" });
  }
}

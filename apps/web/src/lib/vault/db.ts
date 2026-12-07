import { Dexie, type EntityTable } from "dexie";
import type { Lane, VaultItem } from "@offerlane/schema";
import type { Draft } from "../resume/parse";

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
}

export class Vault extends Dexie {
  documents!: EntityTable<ResumeDocument, "name">;
  items!: EntityTable<VaultItem, "id">;
  lanes!: EntityTable<Lane, "id">;
  labels!: EntityTable<Label, "key">;
  applications!: EntityTable<Application, "id">;

  constructor(name = "offerlane") {
    super(name);
    this.version(1).stores({ documents: "name", items: "id, kind", lanes: "id, name" });
    this.version(2).stores({ labels: "key, laneId" });
    this.version(3).stores({ applications: "id, stage" });
  }
}

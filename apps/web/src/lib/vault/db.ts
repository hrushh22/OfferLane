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

export class Vault extends Dexie {
  documents!: EntityTable<ResumeDocument, "name">;
  items!: EntityTable<VaultItem, "id">;
  lanes!: EntityTable<Lane, "id">;
  labels!: EntityTable<Label, "key">;

  constructor(name = "offerlane") {
    super(name);
    this.version(1).stores({ documents: "name", items: "id, kind", lanes: "id, name" });
    this.version(2).stores({ labels: "key, laneId" });
  }
}

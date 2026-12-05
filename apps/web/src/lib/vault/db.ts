import { Dexie, type EntityTable } from "dexie";
import type { Lane, VaultItem } from "@offerlane/schema";

export interface ResumeDocument {
  name: string;
  lines: string[];
}

export class Vault extends Dexie {
  documents!: EntityTable<ResumeDocument, "name">;
  items!: EntityTable<VaultItem, "id">;
  lanes!: EntityTable<Lane, "id">;

  constructor(name = "offerlane") {
    super(name);
    this.version(1).stores({ documents: "name", items: "id, kind", lanes: "id, name" });
  }
}

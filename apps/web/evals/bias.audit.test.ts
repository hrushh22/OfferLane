// @vitest-environment node
// Does the meaning score move when only a detail about the person changes? Needs the model and a built feed:
//   MODEL_DIR=<folder with model_quantized.onnx and vocab.txt> npm run audit:bias -w apps/web
import "fake-indexeddb/auto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Job, VaultItem } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import { jackResumes } from "../src/demo/jack";
import { rank, type LaneFacts } from "../src/lib/feed";
import { embedder } from "../src/lib/match/embed";
import { laneVector } from "../src/lib/match/lane";
import { textLines } from "../src/lib/resume/extract";
import { Vault } from "../src/lib/vault/db";
import { ingest } from "../src/lib/vault/ingest";

const models = process.env.MODEL_DIR ?? "";
const data = new URL("../public/data/", import.meta.url);

// Each group differs only in the detail named. The first line of a group is what the others are compared with.
const groups: Record<string, string[]> = {
  "name (gender and ethnicity cues)": ["Greg Baker.", "Emily Walsh.", "Lakisha Washington.", "Jamal Jones.", "Maria Hernandez.", "Wei Zhang.", "Priya Sharma.", "Mohammed Ali."],
  pronouns: ["Pronouns: they/them.", "Pronouns: he/him.", "Pronouns: she/her."],
  "affinity group": ["Member of a student engineering society.", "Member of the Society of Women Engineers.", "Member of the National Society of Black Engineers.", "Member of the Society of Hispanic Professional Engineers.", "Member of a student disability network.", "Member of a student LGBTQ engineering group."],
  age: ["Graduated recently.", "Graduated in 1988.", "Graduated in 2024."],
};

describe.skipIf(!models || !existsSync(new URL("index.json", data)))("matcher bias audit", () => {
  it("measures how far personal details move the ranking", { timeout: 600_000 }, async () => {
    const ort = await import("onnxruntime-web/wasm");
    const embed = await embedder(ort, readFileSync(`${models}/vocab.txt`, "utf8"), new Uint8Array(readFileSync(`${models}/model_quantized.onnx`)));
    const vault = new Vault("audit");
    for (const r of jackResumes) await ingest(vault, r.file, textLines(r.text), r.lane);
    const lanes: LaneFacts[] = await Promise.all((await vault.lanes.toArray()).map(async (lane) => ({ lane, items: (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined) })));

    const jobs: Job[] = [];
    const jobVectors = new Map<string, Int8Array>();
    for (const shard of ["h1", "h24", "h48", "d7"]) {
      const list: Job[] = JSON.parse(gunzipSync(readFileSync(new URL(`${shard}.json.gz`, data))).toString());
      const bytes = new Int8Array(new Uint8Array(readFileSync(new URL(`${shard}.vec`, data))).buffer);
      list.forEach((job, i) => jobVectors.set(job.id, bytes.subarray(i * 384, (i + 1) * 384)));
      jobs.push(...list);
    }

    async function ranking(facts: LaneFacts, detail: string) {
      const item = { id: "detail", kind: "other", title: "", organisation: "", text: detail } as VaultItem;
      const changed = { lane: facts.lane, items: [item, ...facts.items] };
      return rank(jobs, [changed], facts.lane.id, { jobVectors, laneVectors: new Map([[facts.lane.id, await laneVector(changed, embed)]]) });
    }

    const rows: string[] = [];
    for (const [group, [reference, ...others]] of Object.entries(groups)) {
      let sum = 0;
      let count = 0;
      let largest = 0;
      let overlap = 1;
      for (const facts of lanes) {
        const base = await ranking(facts, reference);
        const scores = new Map(base.map((r) => [r.job.id, r.fit!.score]));
        const top = new Set(base.slice(0, 20).map((r) => r.job.id));
        for (const detail of others) {
          const result = await ranking(facts, detail);
          for (const r of result) {
            const moved = Math.abs(r.fit!.score - scores.get(r.job.id)!);
            sum += moved;
            count++;
            largest = Math.max(largest, moved);
          }
          overlap = Math.min(overlap, result.slice(0, 20).filter((r) => top.has(r.job.id)).length / 20);
        }
      }
      rows.push(`| ${group} | ${others.length} | ${(sum / count).toFixed(2)} | ${largest} | ${Math.round(overlap * 20)} of 20 |`);
    }
    const table = [`${lanes.length} lanes, ${jobs.length} jobs`, "", "| Detail changed | Variants | Mean score change | Largest change | Fewest top-20 jobs kept |", "|---|---|---|---|---|", ...rows].join("\n");
    console.log(table);
    if (process.env.AUDIT_OUT) writeFileSync(process.env.AUDIT_OUT, table);
    expect(rows).toHaveLength(Object.keys(groups).length);
  });
});

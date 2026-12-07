// @vitest-environment node
// Turns a list of judged (lane, job title, company, good) rows into answers with real match features, then prints the
// method comparison. Needs the model and a feed folder:
//   MODEL_DIR=... DATA_DIR=... VERDICTS=verdicts.json OUT=labels.json npm run audit:bias -w apps/web
import "fake-indexeddb/auto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Job } from "@offerlane/schema";
import { describe, expect, it } from "vitest";
import { jackResumes } from "../src/demo/jack";
import { rank, type LaneFacts } from "../src/lib/feed";
import { embedder } from "../src/lib/match/embed";
import { laneVector } from "../src/lib/match/lane";
import { compare } from "../src/lib/match/labelling";
import { textLines } from "../src/lib/resume/extract";
import { Vault, type Label } from "../src/lib/vault/db";
import { ingest } from "../src/lib/vault/ingest";

const { MODEL_DIR: models = "", DATA_DIR: dir = "", VERDICTS: verdicts = "", OUT: out = "" } = process.env;

describe.skipIf(!models || !existsSync(`${dir}/index.json`) || !existsSync(verdicts))("judged answers", () => {
  it("builds answers with features", { timeout: 600_000 }, async () => {
    const ort = await import("onnxruntime-web/wasm");
    const embed = await embedder(ort, readFileSync(`${models}/vocab.txt`, "utf8"), new Uint8Array(readFileSync(`${models}/model_quantized.onnx`)));
    const vault = new Vault("judged");
    for (const r of jackResumes) await ingest(vault, r.file, textLines(r.text), r.lane);
    const lanes: LaneFacts[] = await Promise.all((await vault.lanes.toArray()).map(async (lane) => ({ lane, items: (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined) })));
    const jobs: Job[] = [];
    const jobVectors = new Map<string, Int8Array>();
    for (const shard of ["h1", "h24", "h48", "d7"]) {
      const list: Job[] = JSON.parse(gunzipSync(readFileSync(`${dir}/${shard}.json.gz`)).toString());
      const bytes = new Int8Array(new Uint8Array(readFileSync(`${dir}/${shard}.vec`)).buffer);
      list.forEach((job, i) => jobVectors.set(job.id, bytes.subarray(i * 384, (i + 1) * 384)));
      jobs.push(...list);
    }
    const rows: { lane: string; title: string; company: string; good: boolean }[] = JSON.parse(readFileSync(verdicts, "utf8"));
    const labels: Label[] = [];
    let missing = 0;
    for (const facts of lanes) {
      const wanted = rows.filter((r) => r.lane === facts.lane.name);
      if (!wanted.length) continue;
      const ranked = rank(jobs, lanes, facts.lane.id, { jobVectors, laneVectors: new Map([[facts.lane.id, await laneVector(facts, embed)]]) });
      for (const row of wanted) {
        const hit = ranked.find((r) => r.job.title === row.title && r.job.company === row.company && r.fit);
        if (!hit) { missing++; continue; }
        labels.push({ key: `${facts.lane.id}|${hit.job.id}`, laneId: facts.lane.id, jobId: hit.job.id, title: row.title, company: row.company, features: hit.fit!.features, good: row.good, at: new Date().toISOString() });
      }
    }
    console.log(JSON.stringify({ labelled: labels.length, good: labels.filter((l) => l.good).length, missing }));
    console.log(JSON.stringify(compare(labels)));
    if (out) writeFileSync(out, JSON.stringify(labels, null, 2));
    if (out) writeFileSync(`${out}.compare.json`, JSON.stringify(compare(labels), null, 2));
    expect(labels.length).toBeGreaterThan(0);
  });
});

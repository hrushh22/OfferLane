import { wordPieces } from "./tokenizer";

// The same model and revision as the crawler (crawler/feed/embed.py), so job and lane vectors are comparable.
const REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3";
const BASE = `https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/${REVISION}/`;

export type Embed = (text: string) => Promise<Float32Array>;

async function download(name: string): Promise<ArrayBuffer> {
  const url = BASE + name;
  const cache = await globalThis.caches?.open("offerlane-models").catch(() => undefined);
  const kept = await cache?.match(url);
  if (kept) return kept.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error("The matching model couldn't be downloaded.");
  await cache?.put(url, res.clone()).catch(() => undefined);
  return res.arrayBuffer();
}

/** Runs bge-small in this browser. Only the model is downloaded; no resume text is sent anywhere. */
export async function loadEmbedder(): Promise<Embed> {
  const [ort, vocab, model] = await Promise.all([import("onnxruntime-web/wasm"), download("vocab.txt"), download("onnx/model_quantized.onnx")]);
  return embedder(ort, new TextDecoder().decode(vocab), new Uint8Array(model));
}

/** Also used by the bias audit, so that it measures the same code the app runs. */
export async function embedder(ort: typeof import("onnxruntime-web/wasm"), vocab: string, model: Uint8Array): Promise<Embed> {
  ort.env.wasm.numThreads = 1; // threads need headers that GitHub Pages can't send
  const session = await ort.InferenceSession.create(model);
  const tokenize = wordPieces(vocab);
  return async (text) => {
    const ids = tokenize(text);
    const tensor = (values: number[]) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, ids.length]);
    const output = await session.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) });
    // The first token's vector stands for the whole text.
    return normalise((output.last_hidden_state.data as Float32Array).slice(0, 384));
  };
}

export function normalise(v: Float32Array): Float32Array {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

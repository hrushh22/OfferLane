/**
 * An optional language model that runs inside the browser (WebGPU, WebLLM). Nothing is sent anywhere:
 * the model files are downloaded once and cached. Every feature that uses it must also work without it.
 */
export const MODEL = { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", size: "about 1 GB" };

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Answers a chat. Features take this as a parameter, so tests can pass a fake. */
export type Chat = (messages: Message[], options?: { maxTokens?: number; temperature?: number }) => Promise<string>;

export const canRunModel = () => typeof navigator !== "undefined" && "gpu" in navigator;

let loading: Promise<Chat> | undefined;

/** Loads the model once. `onProgress` gets a short human-readable line while it downloads. */
export function loadModel(onProgress?: (text: string) => void): Promise<Chat> {
  loading ??= (async () => {
    if (!canRunModel()) throw new Error("This browser can't run the model. Use a recent Chrome or Edge on a laptop or desktop.");
    const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
    const engine = await CreateMLCEngine(MODEL.id, { initProgressCallback: (r) => onProgress?.(r.text) });
    const chat: Chat = async (messages, options) => {
      const reply = await engine.chat.completions.create({ messages, max_tokens: options?.maxTokens ?? 512, temperature: options?.temperature ?? 0.4 });
      return reply.choices[0]?.message.content?.trim() ?? "";
    };
    return chat;
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

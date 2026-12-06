import { useCallback, useEffect, useState } from "react";
import type { LaneFacts } from "../lib/feed";
import { loadEmbedder, type Embed } from "../lib/match/embed";
import { laneVector } from "../lib/match/lane";

const KEY = "offerlane.meaning";
let shared: Promise<Embed> | undefined;

/** Meaning match is off until asked for, because it downloads a model; the choice is remembered. */
export function useMeaning(facts: LaneFacts[] | undefined) {
  const [on, setOn] = useState(() => globalThis.localStorage?.getItem(KEY) === "on");
  const [result, setResult] = useState<{ facts?: LaneFacts[]; vectors?: Map<string, Float32Array>; error?: string }>({});

  useEffect(() => {
    if (!on || !facts?.length) return;
    let live = true;
    (async () => {
      shared ??= loadEmbedder();
      const embed = await shared;
      const vectors = new Map<string, Float32Array>();
      for (const f of facts) vectors.set(f.lane.id, await laneVector(f, embed));
      if (live) setResult({ facts, vectors });
    })().catch(() => {
      shared = undefined;
      if (live) setResult({ facts, error: "Meaning match couldn't start. Check your connection and try again." });
    });
    return () => {
      live = false;
    };
  }, [on, facts]);

  const toggle = useCallback((next: boolean) => {
    globalThis.localStorage?.setItem(KEY, next ? "on" : "off");
    setResult({});
    setOn(next);
  }, []);

  return { on, toggle, vectors: on ? result.vectors : undefined, error: result.error, working: on && !!facts?.length && result.facts !== facts };
}

import { healthSchema, type Health } from "@offerlane/schema";

export type ApiState =
  | { kind: "unconfigured" }
  | { kind: "checking" }
  | { kind: "up"; health: Health }
  | { kind: "down" };

/** A sleeping free-tier server takes about 30 s to wake, so the timeout is generous. */
export async function checkApi(base: string, fetcher: typeof fetch = fetch, timeoutMs = 60_000): Promise<ApiState> {
  if (!base) return { kind: "unconfigured" };
  try {
    const res = await fetcher(`${base.replace(/\/+$/, "")}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { kind: "down" };
    return { kind: "up", health: healthSchema.parse(await res.json()) };
  } catch {
    return { kind: "down" };
  }
}

import { describe, expect, it } from "vitest";
import { checkApi } from "./health";

const reply = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), { status });
const good = { status: "ok", service: "offerlane-api", version: "0.1.0", commit: "abc1234", uptime_seconds: 3 };

describe("checkApi", () => {
  it("says unconfigured without a base URL", async () => {
    expect(await checkApi("")).toEqual({ kind: "unconfigured" });
  });
  it("accepts a response that matches the schema", async () => {
    expect(await checkApi("https://api.test/", reply(good))).toEqual({ kind: "up", health: good });
  });
  it("rejects a response that breaks the schema", async () => {
    expect(await checkApi("https://api.test", reply({ status: "ok" }))).toEqual({ kind: "down" });
  });
  it("reports an error status as down", async () => {
    expect(await checkApi("https://api.test", reply(good, 503))).toEqual({ kind: "down" });
  });
});

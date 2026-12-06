import type { LaneFacts } from "../feed";
import { normalise, type Embed } from "./embed";

/** One vector for a lane: half what it is looking for, half what the resume shows. */
export async function laneVector({ lane, items }: LaneFacts, embed: Embed): Promise<Float32Array> {
  const skills = items.filter((i) => i.kind === "skill").map((i) => i.text);
  const aim = await embed(`${lane.targetTitles.join(", ") || lane.name}. Skills: ${skills.join(", ")}`);
  const facts: Float32Array[] = [];
  for (const item of items.filter((i) => i.kind !== "skill").slice(0, 20)) facts.push(await embed(`${item.title}. ${item.text}`));
  if (!facts.length) return aim;
  const average = normalise(aim.map((_, i) => facts.reduce((sum, f) => sum + f[i], 0)));
  return normalise(aim.map((x, i) => x + average[i]));
}

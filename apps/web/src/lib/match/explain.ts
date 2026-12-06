import type { VaultItem } from "@offerlane/schema";
import type { LaneFacts } from "../feed";
import { tokens } from "../search/bm25";

export interface Explanation {
  evidence: { skill: string; fact: VaultItem }[]; // asked for, and shown by a fact in this lane
  elsewhere: { skill: string; lane: string }[]; // not in this lane, but in another of yours
  absent: string[]; // not found in any lane: don't claim it unless it is true and added
}

const mentions = (item: VaultItem, skill: string) => ` ${tokens(`${item.text} ${item.title}`).join(" ")} `.includes(` ${tokens(skill).join(" ")} `);

/** What to emphasise and what is missing for one job, using only facts that are already in the vault. */
export function explain(skills: string[], laneId: string, lanes: LaneFacts[]): Explanation {
  const own = lanes.find((l) => l.lane.id === laneId)?.items ?? [];
  const result: Explanation = { evidence: [], elsewhere: [], absent: [] };
  for (const skill of skills) {
    // A bullet that shows the skill in use says more than a line in a skills list.
    const found = own.filter((i) => mentions(i, skill)).sort((a, b) => Number(a.kind === "skill") - Number(b.kind === "skill"))[0];
    if (found) {
      result.evidence.push({ skill, fact: found });
      continue;
    }
    const other = lanes.find((l) => l.lane.id !== laneId && l.items.some((i) => mentions(i, skill)));
    if (other) result.elsewhere.push({ skill, lane: other.lane.name });
    else result.absent.push(skill);
  }
  return result;
}

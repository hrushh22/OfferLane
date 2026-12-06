import { useState } from "react";
import type { Fit, LaneFacts } from "../lib/feed";
import { explain } from "../lib/match/explain";

/** The points behind a score, and the facts of yours that back it up. Worked out only when opened. */
export function Why({ fit, skills, lanes, learned }: { fit: Fit; skills: string[]; lanes: LaneFacts[]; learned: boolean }) {
  const [open, setOpen] = useState(false);
  const found = open ? explain(skills, fit.lane.id, lanes) : undefined;
  return (
    <details className="py-1 text-muted" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">Why {fit.score}?</summary>
      <ul>
        {fit.parts.map((p) => (
          <li key={p.name}>
            {p.name}: {Math.round(p.points)} of {Math.round(p.max)}
          </li>
        ))}
      </ul>
      {learned && <p>Weights adjusted from your answers.</p>}
      {found && found.evidence.length > 0 && (
        <>
          <p className="pt-1 font-medium">Show these</p>
          <ul>
            {found.evidence.map(({ skill, fact }) => (
              <li key={skill}>
                {skill}: “{fact.text}” <span>({(fact.sources.find((s) => s.document === fit.lane.baseDocument) ?? fact.sources[0])?.document})</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {found?.elsewhere.map(({ skill, lane }) => (
        <p key={skill}>{skill}: not in this lane, but in your {lane} lane.</p>
      ))}
      {found && found.absent.length > 0 && <p>Not found in any lane: {found.absent.join(", ")}.</p>}
    </details>
  );
}

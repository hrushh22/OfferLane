import { useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import type { Fit, Ranked } from "../lib/feed";
import { TARGET, compare, nextToLabel } from "../lib/match/labelling";
import type { Label } from "../lib/vault/db";
import type { Job } from "@offerlane/schema";

interface Props {
  ranked: Ranked[];
  labels: Label[];
  answers: Map<string, boolean>;
  hasMeaning: boolean;
  onAnswer: (job: Job, fit: Fit, good: boolean) => unknown;
}

/** One job at a time, with the score hidden so that it can't steer the answer. */
export function Labelling({ ranked, labels, answers, hasMeaning, onAnswer }: Props) {
  const [skipped, setSkipped] = useState(() => new Set<string>());
  const next = nextToLabel(ranked, answers, skipped);
  const results = compare(labels);
  return (
    <Card className="space-y-3">
      <p role="status" className="text-sm text-muted">
        {labels.length} of {TARGET} answers.
        {!hasMeaning && " Switch meaning match on first, so that these answers can compare it with the other methods."}
      </p>
      {next?.fit ? (
        <>
          <div>
            <h3 className="font-medium">
              <a href={next.job.url} target="_blank" rel="noreferrer" className="hover:underline">{next.job.title}</a>
            </h3>
            <p className="text-sm text-muted">{[next.job.company, next.job.location].filter(Boolean).join(" · ")}</p>
          </div>
          <p className="text-sm">{next.job.snippet}</p>
          <div className="flex flex-wrap gap-1.5">
            {next.job.skills.map((s) => (
              <Badge key={s}>{s}</Badge>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onAnswer(next.job, next.fit!, true)}>Good fit for {next.fit.lane.name}</Button>
            <Button onClick={() => onAnswer(next.job, next.fit!, false)}>Not a fit</Button>
            <Button onClick={() => setSkipped(new Set([...skipped, next.job.id]))}>Skip</Button>
          </div>
        </>
      ) : (
        <p className="text-sm">No more jobs to ask about here. Try a longer time window, clear a level, or pick another lane.</p>
      )}
      {results && (
        <table className="text-sm">
          <caption className="pb-1 text-left text-muted">
            Your results so far: {results.answers} answers in {results.lanes} lane{results.lanes > 1 && "s"}. Higher is better; few answers mean little.
          </caption>
          <thead>
            <tr className="text-left">
              <th className="pr-4">Method</th>
              <th className="pr-4">NDCG@10</th>
              <th>MRR</th>
            </tr>
          </thead>
          <tbody>
            {results.rows.map((r) => (
              <tr key={r.method}>
                <td className="pr-4">{r.method}</td>
                <td className="pr-4">{r.ndcg.toFixed(2)}</td>
                <td>{r.mrr.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ALL_LANES, ago, filter, loadFeed, postedTime, rank, windows, type Window } from "../lib/feed";
import type { Vault } from "../lib/vault/db";

const chip = "rounded-full border border-line px-3 py-1 text-sm aria-pressed:bg-accent aria-pressed:text-accent-text";
const field = "rounded-lg border border-line bg-bg px-3 py-2 text-sm";

export function Feed({ vault }: { vault: Vault }) {
  const [window_, setWindow] = useState<Window>(windows[1]);
  const [laneId, setLaneId] = useState("");
  const [query, setQuery] = useState("");
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [earlyCareer, setEarlyCareer] = useState(false);
  const [limit, setLimit] = useState(30);
  const [feed, setFeed] = useState<{ window: Window; data?: Awaited<ReturnType<typeof loadFeed>>; error?: string; at: number }>();

  const lanes = useLiveQuery(() => vault.lanes.orderBy("name").toArray(), [vault]);
  const facts = useLiveQuery(async () => {
    const all = await vault.lanes.toArray();
    return Promise.all(all.map(async (lane) => ({ lane, items: (await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined) })));
  }, [vault]);

  useEffect(() => {
    let live = true;
    loadFeed(import.meta.env.BASE_URL, window_)
      .then((data) => live && setFeed({ window: window_, data, at: Date.now() }))
      .catch(() => live && setFeed({ window: window_, error: "The job feed isn't available right now.", at: Date.now() }));
    return () => {
      live = false;
    };
  }, [window_]);

  const loading = feed?.window !== window_;
  const results = useMemo(
    () => (feed?.data ? rank(filter(feed.data.jobs, window_, { query, remoteOnly, earlyCareer }, feed.at), facts ?? [], laneId) : []),
    [feed, window_, query, remoteOnly, earlyCareer, facts, laneId],
  );

  return (
    <section aria-label="Jobs" className="space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Posted within">
          {windows.map((w) => (
            <button key={w.id} type="button" className={chip} aria-pressed={w.id === window_.id} onClick={() => (setWindow(w), setLimit(30))}>
              {w.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select className={field} aria-label="Lane" value={laneId} onChange={(e) => setLaneId(e.target.value)}>
            <option value="">No lane: newest first</option>
            {lanes && lanes.length > 1 && <option value={ALL_LANES}>All lanes: best fit for each job</option>}
            {lanes?.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <input type="search" className={field} aria-label="Search jobs" placeholder="Title, company, place or skill" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} /> Remote
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={earlyCareer} onChange={(e) => setEarlyCareer(e.target.checked)} /> Early career
          </label>
        </div>
        <p role="status" className="text-sm text-muted">
          {loading
            ? "Loading jobs…"
            : (feed.error ?? `${results.length} jobs. Feed updated ${ago(Date.parse(feed.data!.index.generatedAt), feed.at)}, ${feed.data!.index.open.toLocaleString("en-US")} openings tracked.`)}
        </p>
        {laneId && <p className="text-xs text-muted">The score counts shared skills and title words. Better matching is being built.</p>}
      </Card>
      <ul className="space-y-3">
        {!loading &&
          results.slice(0, limit).map(({ job, fit, better }) => {
            const checked = feed.data?.index.checked[job.id.split(":").slice(0, 2).join(":")];
            return (
              <li key={job.id}>
                <Card className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-medium">
                        <a href={job.url} target="_blank" rel="noreferrer" className="hover:underline">{job.title}</a>
                      </h3>
                      <p className="text-sm text-muted">{[job.company, job.location].filter(Boolean).join(" · ")}</p>
                    </div>
                    {fit && (
                      <Badge tone={fit.score >= 60 ? "good" : "neutral"}>
                        {fit.score} match{laneId === ALL_LANES && ` · ${fit.lane.name}`}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {job.remote && <Badge>Remote</Badge>}
                    <Badge>{job.seniority}</Badge>
                    {job.salaryMax > 0 && <Badge>${Math.round(job.salaryMin / 1000)}K–${Math.round(job.salaryMax / 1000)}K</Badge>}
                    {job.skills.slice(0, 8).map((s) => (
                      <Badge key={s} tone={fit?.matched.includes(s) ? "good" : "neutral"}>{s}</Badge>
                    ))}
                  </div>
                  {fit && fit.missing.length > 0 && <p className="text-xs text-muted">Not in this lane: {fit.missing.slice(0, 6).join(", ")}</p>}
                  {better && (
                    <button type="button" className="text-xs text-accent underline" onClick={() => setLaneId(better.lane.id)}>
                      {better.lane.name} lane fits better: {better.score} against {fit?.score}
                    </button>
                  )}
                  <p className="text-xs text-muted">
                    {job.postedAt ? "Posted" : "First seen"} {ago(postedTime(job), feed.at)}
                    {checked ? ` · still open, checked ${ago(Date.parse(checked), feed.at)}` : ""}
                  </p>
                </Card>
              </li>
            );
          })}
      </ul>
      {!loading && results.length > limit && <Button onClick={() => setLimit((n) => n + 30)}>Show more</Button>}
    </section>
  );
}

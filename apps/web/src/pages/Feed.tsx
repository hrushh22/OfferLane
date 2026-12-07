import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ALL_LANES, FAMILIES, LEVELS, ago, filter, loadFeed, loadVectors, postedTime, rank, windows, type Fit, type Window } from "../lib/feed";
import { learnWeights } from "../lib/match/learn";
import type { Vault } from "../lib/vault/db";
import type { Job } from "@offerlane/schema";
import { save as saveToTracker } from "../lib/tracker";
import { Labelling } from "./Labelling";
import { useMeaning } from "./useMeaning";
import { Why } from "./Why";

const chip = "rounded-full border border-line px-3 py-1 text-sm aria-pressed:bg-accent aria-pressed:text-accent-text";
const field = "rounded-lg border border-line bg-bg px-3 py-2 text-sm";

const visaWords = { restricted: "Citizenship or clearance rule", no: "No visa sponsorship", offered: "Visa sponsorship mentioned" };

export function Feed({ vault }: { vault: Vault }) {
  const [window_, setWindow] = useState<Window>(windows[1]);
  const [laneId, setLaneId] = useState("");
  const [query, setQuery] = useState("");
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [levels, setLevels] = useState<string[]>([]);
  const [families, setFamilies] = useState<string[]>([]);
  const [needsSponsorship, setNeedsSponsorship] = useState(false);
  const [limit, setLimit] = useState(30);
  const [labelling, setLabelling] = useState(false);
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

  const labels = useLiveQuery(() => vault.labels.toArray(), [vault]);
  const weights = useMemo(() => {
    const learned = new Map<string, number[]>();
    for (const id of new Set(labels?.map((l) => l.laneId))) {
      const w = learnWeights(labels!.filter((l) => l.laneId === id));
      if (w) learned.set(id, w);
    }
    return learned;
  }, [labels]);
  const tracked = useLiveQuery(async () => new Set(await vault.applications.toCollection().primaryKeys()), [vault]);
  const answers = useMemo(() => new Map(labels?.map((l) => [l.key, l.good])), [labels]);

  const meaning = useMeaning(facts);
  const [jobVectors, setJobVectors] = useState<Map<string, Int8Array>>();
  useEffect(() => {
    if (!meaning.on || !feed?.data?.index.vectors) return;
    let live = true;
    loadVectors(import.meta.env.BASE_URL, feed.window, feed.data.shards)
      .then((v) => live && setJobVectors(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [meaning.on, feed]);

  async function answer(job: Job, fit: Fit, good: boolean) {
    const key = `${fit.lane.id}|${job.id}`;
    if (answers.get(key) === good) return vault.labels.delete(key);
    await vault.labels.put({ key, laneId: fit.lane.id, jobId: job.id, title: job.title, company: job.company, features: fit.features, good, at: new Date().toISOString() });
  }

  function exportAnswers() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(labels, null, 2)], { type: "application/json" }));
    link.download = "offerlane-answers.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const loading = feed?.window !== window_;
  const results = useMemo(
    () => (feed?.data ? rank(filter(feed.data.jobs, window_, { query, remoteOnly, levels, families, needsSponsorship }, feed.at), facts ?? [], laneId, {
      jobVectors: meaning.on ? jobVectors : undefined,
      laneVectors: meaning.vectors,
      weights,
    }) : []),
    [feed, window_, query, remoteOnly, levels, families, needsSponsorship, facts, laneId, meaning.on, meaning.vectors, jobVectors, weights],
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
          <label className="flex items-center gap-1.5" title="Hides ads whose wording rules out sponsorship or asks for citizenship or a clearance">
            <input type="checkbox" checked={needsSponsorship} onChange={(e) => setNeedsSponsorship(e.target.checked)} /> I need visa sponsorship
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kind of role">
          {FAMILIES.map((f) => (
            <button key={f.id} type="button" className={chip} aria-pressed={families.includes(f.id)} onClick={() => (setFamilies((on) => (on.includes(f.id) ? on.filter((x) => x !== f.id) : [...on, f.id])), setLimit(30))}>
              {f.label}
            </button>
          ))}
          {!!families.length && <button type="button" className="text-xs text-muted underline" onClick={() => setFamilies([])}>Any kind</button>}
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Level">
          {LEVELS.map((l) => (
            <button key={l.id} type="button" className={chip} aria-pressed={levels.includes(l.id)} onClick={() => (setLevels((on) => (on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id])), setLimit(30))}>
              {l.label}
            </button>
          ))}
          {!!levels.length && <button type="button" className="text-xs text-muted underline" onClick={() => setLevels([])}>Any level</button>}
        </div>
        <p role="status" className="text-sm text-muted">
          {loading
            ? "Loading jobs…"
            : (feed.error ?? `${results.length} jobs. Feed updated ${ago(Date.parse(feed.data!.index.generatedAt), feed.at)}, ${feed.data!.index.open.toLocaleString("en-US")} openings tracked.`)}
        </p>
        {laneId && (
          <div className="space-y-2 text-xs text-muted">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={meaning.on} onChange={(e) => meaning.toggle(e.target.checked)} />
              Meaning match: runs a small model in your browser (about 45 MB, downloaded once). Your resume stays on this device.
            </label>
            {meaning.working && <p>Reading your lanes…</p>}
            {meaning.error && <p>{meaning.error}</p>}
            {meaning.on && !loading && !feed.data?.index.vectors && <p>This feed has no job vectors yet, so meaning isn't counted.</p>}
            <p>Mark jobs as a good fit or not. After a few of each, a lane learns which parts of the score matter to you.</p>
            <div className="flex flex-wrap gap-2">
              {laneId !== ALL_LANES && <Button onClick={() => setLabelling((on) => !on)}>{labelling ? "Back to the list" : "Answer one at a time"}</Button>}
              {!!labels?.length && <Button onClick={exportAnswers}>Export {labels.length} answers</Button>}
            </div>
          </div>
        )}
      </Card>
      {labelling && laneId && laneId !== ALL_LANES && !loading && (
        <Labelling ranked={results} labels={labels ?? []} answers={answers} hasMeaning={!!meaning.vectors && !!jobVectors} onAnswer={answer} />
      )}
      <ul className="space-y-3" hidden={labelling && !!laneId && laneId !== ALL_LANES}>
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
                    {job.visa && <Badge tone={job.visa === "offered" ? "good" : "neutral"}>{visaWords[job.visa]}</Badge>}
                    {job.h1b && <Badge tone="good">{job.h1b} H-1B filings in FY2026</Badge>}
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
                  <button type="button" className={`${chip} text-xs`} disabled={tracked?.has(job.id)} onClick={() => saveToTracker(vault, { ...job, lane: fit?.lane.name })}>
                    {tracked?.has(job.id) ? "In your tracker" : "Save to tracker"}
                  </button>
                  {fit && (
                    <div className="flex flex-wrap items-start gap-2 text-xs">
                      {([["Good fit", true], ["Not for me", false]] as const).map(([text, good]) => (
                        <button key={text} type="button" className={`${chip} text-xs`} aria-pressed={answers.get(`${fit.lane.id}|${job.id}`) === good} onClick={() => answer(job, fit, good)}>
                          {text}
                        </button>
                      ))}
                      <Why fit={fit} skills={job.skills} lanes={facts ?? []} learned={weights.has(fit.lane.id)} />
                    </div>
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
      {!loading && !labelling && results.length > limit && <Button onClick={() => setLimit((n) => n + 30)}>Show more</Button>}
    </section>
  );
}

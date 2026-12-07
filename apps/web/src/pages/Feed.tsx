import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ALL_LANES, FAMILIES, LEVELS, ago, filter, loadFeed, loadVectors, postedTime, rank, windows, type Fit, type Window } from "../lib/feed";
import { learnWeights } from "../lib/match/learn";
import type { Vault } from "../lib/vault/db";
import type { Job } from "@offerlane/schema";
import { markApplied, save as saveToTracker } from "../lib/tracker";
import { getProfile } from "../lib/vault/profile";
import { Labelling } from "./Labelling";
import { useMeaning } from "./useMeaning";
import { Why } from "./Why";

const chip = "rounded-full border border-line px-3 py-1 text-sm aria-pressed:bg-accent aria-pressed:text-accent-text";
const field = "rounded-lg border border-line bg-bg px-3 py-2 text-sm";
const seg = "rounded-full px-4 py-1.5 text-sm font-medium text-muted aria-pressed:bg-accent aria-pressed:text-accent-text disabled:opacity-50";

const visaWords = { restricted: "Citizenship or clearance rule", no: "No visa sponsorship", offered: "Visa sponsorship mentioned" };

export function Feed({ vault, onTailor }: { vault: Vault; onTailor?: (job: Job, laneId?: string) => void }) {
  const [window_, setWindow] = useState<Window>(windows[3]);
  const [laneChoice, setLaneId] = useState<string>();
  const [query, setQuery] = useState("");
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [levels, setLevels] = useState<string[]>([]);
  const [families, setFamilies] = useState<string[]>([]);
  const [sponsorChoice, setNeedsSponsorship] = useState<boolean>();
  const [asking, setAsking] = useState("");
  const [usedResume, setUsedResume] = useState("");
  const [limit, setLimit] = useState(30);
  const [labelling, setLabelling] = useState(false);
  const [feed, setFeed] = useState<{ window: Window; data?: Awaited<ReturnType<typeof loadFeed>>; error?: string; at: number }>();

  const lanes = useLiveQuery(() => vault.lanes.orderBy("name").toArray(), [vault]);
  const profile = useLiveQuery(() => getProfile(vault), [vault]);
  // Each resume is matched together with the facts imported on the Profile page.
  const facts = useLiveQuery(async () => {
    const all = await vault.lanes.toArray();
    const shared = (await vault.items.bulkGet((await getProfile(vault)).itemIds)).filter((i) => i !== undefined);
    return Promise.all(all.map(async (lane) => ({ lane, items: [...(await vault.items.bulkGet(lane.itemIds)).filter((i) => i !== undefined), ...shared] })));
  }, [vault]);
  // Until you choose, show best matches when there are resumes, and use your Profile's sponsorship answer.
  const laneId = laneChoice ?? (lanes?.length ? (lanes.length > 1 ? ALL_LANES : lanes[0].id) : "");
  const needsSponsorship = sponsorChoice ?? profile?.needsSponsorship ?? false;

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

  const toggle = (set: (f: (on: string[]) => string[]) => void, id: string) => (set((on) => (on.includes(id) ? on.filter((x) => x !== id) : [...on, id])), setLimit(30));
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted";

  return (
    <section aria-label="Jobs" className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <Card className="space-y-4 p-4">
          <div className="space-y-2">
            <h2 className={heading}>Posted within</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Posted within">
              {windows.map((w) => (
                <button key={w.id} type="button" className={chip} aria-pressed={w.id === window_.id} onClick={() => (setWindow(w), setLimit(30))}>
                  {w.label}
                </button>
              ))}
            </div>
          </div>
          {window_.id === "any" && <p className="text-xs text-muted">Past 30 days, only internships and new-grad roles that are still open.</p>}
          <div className="space-y-2">
            <h2 className={heading}>Kind of role</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of role">
              {FAMILIES.map((f) => (
                <button key={f.id} type="button" className={chip} aria-pressed={families.includes(f.id)} onClick={() => toggle(setFamilies, f.id)}>
                  {f.label}
                </button>
              ))}
              {!!families.length && <button type="button" className="text-xs text-muted underline" onClick={() => setFamilies([])}>Any kind</button>}
            </div>
          </div>
          <div className="space-y-2">
            <h2 className={heading}>Level</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Level">
              {LEVELS.map((l) => (
                <button key={l.id} type="button" className={chip} aria-pressed={levels.includes(l.id)} onClick={() => toggle(setLevels, l.id)}>
                  {l.label}
                </button>
              ))}
              {!!levels.length && <button type="button" className="text-xs text-muted underline" onClick={() => setLevels([])}>Any level</button>}
            </div>
          </div>
          <div className="space-y-1.5 text-sm">
            <h2 className={heading}>Options</h2>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} /> Remote
            </label>
            <label className="flex items-center gap-2" title="Hides ads whose wording rules out sponsorship or asks for citizenship or a clearance">
              <input type="checkbox" checked={needsSponsorship} onChange={(e) => setNeedsSponsorship(e.target.checked)} /> I need visa sponsorship
            </label>
          </div>
        </Card>
        {laneId && (
          <Card className="p-4 text-sm">
            <details>
              <summary className={`${heading} cursor-pointer`}>Matching settings</summary>
            <div className="mt-2 space-y-2 text-xs text-muted">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={meaning.on} onChange={(e) => meaning.toggle(e.target.checked)} />
                <span>Meaning match: runs a small model in your browser (about 45 MB, downloaded once). Your resume stays on this device.</span>
              </label>
              {meaning.working && <p>Reading your resumes…</p>}
              {meaning.error && <p>{meaning.error}</p>}
              {meaning.on && !loading && !feed.data?.index.vectors && <p>This feed has no job vectors yet, so meaning isn't counted.</p>}
              <p>Mark jobs as a good fit or not. After a few of each, the match learns which parts of the score matter to you.</p>
              <div className="flex flex-wrap gap-2">
                {laneId !== ALL_LANES && <Button onClick={() => setLabelling((on) => !on)}>{labelling ? "Back to the list" : "Answer one at a time"}</Button>}
                {!!labels?.length && <Button onClick={exportAnswers}>Export {labels.length} answers</Button>}
              </div>
            </div>
            </details>
          </Card>
        )}
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Show" className="inline-flex rounded-full border border-line bg-surface p-0.5">
            <button type="button" className={seg} aria-pressed={!laneId} onClick={() => (setLaneId(""), setLimit(30))}>All jobs</button>
            <button
              type="button"
              className={seg}
              aria-pressed={!!laneId}
              disabled={!lanes?.length}
              onClick={() => (setLaneId(lanes!.length > 1 ? ALL_LANES : lanes![0].id), setLimit(30))}
            >
              Best matches
            </button>
          </div>
          {laneId ? (
            <label className="flex items-center gap-2 text-sm text-muted">
              for
              <select className={field} aria-label="Resume" value={laneId} onChange={(e) => (setLaneId(e.target.value), setLimit(30))}>
                {lanes && lanes.length > 1 && <option value={ALL_LANES}>All my resumes</option>}
                {lanes?.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <span className="text-sm text-muted">
              {lanes?.length ? "Every opening, newest first. Search by keyword." : "Add a resume on the Profile tab to see your best matches."}
            </span>
          )}
        </div>
        <input type="search" className={`${field} w-full py-3 text-base`} aria-label="Search jobs" placeholder="Search title, company, place or skill" value={query} onChange={(e) => setQuery(e.target.value)} />
        <p role="status" className="text-sm text-muted">
          {loading
            ? "Loading jobs…"
            : (feed.error ?? `${results.length.toLocaleString("en-US")} jobs. Feed updated ${ago(Date.parse(feed.data!.index.generatedAt), feed.at)}, ${feed.data!.index.open.toLocaleString("en-US")} openings tracked.`)}
        </p>
        {labelling && laneId && laneId !== ALL_LANES && !loading && (
          <Labelling ranked={results} labels={labels ?? []} answers={answers} hasMeaning={!!meaning.vectors && !!jobVectors} onAnswer={answer} />
        )}
        <ul className="space-y-3" hidden={labelling && !!laneId && laneId !== ALL_LANES}>
          {!loading &&
            results.slice(0, limit).map(({ job, fit, better }) => {
              const checked = feed.data?.index.checked[job.id.split(":").slice(0, 2).join(":")];
              const age = feed.at - postedTime(job);
              return (
                <li key={job.id}>
                  <Card className="flex gap-4 p-4 transition-colors hover:border-accent">
                    <Logo company={job.company} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold leading-snug">
                            <a href={job.url} target="_blank" rel="noreferrer" className="hover:underline">{job.title}</a>
                          </h3>
                          <p className="text-sm text-muted">
                            <span className="font-medium text-text">{job.company}</span>
                            {job.location && ` · ${job.location}`} · {ago(postedTime(job), feed.at)}
                          </p>
                        </div>
                        {fit && <Score value={fit.score} lane={laneId === ALL_LANES ? fit.lane.name : undefined} />}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {age < 24 * 3_600_000 && <Badge tone="good">New</Badge>}
                        {job.salaryMax > 0 && <Badge className="text-text">${Math.round(job.salaryMin / 1000)}K–${Math.round(job.salaryMax / 1000)}K</Badge>}
                        {job.remote && <Badge>Remote</Badge>}
                        <Badge>{job.seniority}</Badge>
                        {job.visa && <Badge tone={job.visa === "offered" ? "good" : "warn"}>{visaWords[job.visa]}</Badge>}
                        {job.h1b && <Badge tone="good">{job.h1b} H-1B filings in FY2026</Badge>}
                        {job.skills.slice(0, 8).map((s) => (
                          <Badge key={s} tone={fit?.matched.includes(s) ? "good" : "neutral"}>{s}</Badge>
                        ))}
                      </div>
                      {fit && fit.missing.length > 0 && <p className="text-xs text-muted">Not on this resume: {fit.missing.slice(0, 6).join(", ")}</p>}
                      {better && (
                        <button type="button" className="text-xs text-accent underline" onClick={() => setLaneId(better.lane.id)}>
                          Your {better.lane.name} resume fits better: {better.score} against {fit?.score}
                        </button>
                      )}
                      <div className="flex flex-wrap items-start gap-2 text-xs">
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full bg-accent px-3 py-1 font-medium text-accent-text hover:opacity-90"
                          onClick={() => (setAsking(job.id), setUsedResume(fit?.lane.name ?? lanes?.[0]?.name ?? ""))}
                        >
                          Apply
                        </a>
                        {onTailor && (
                          <button type="button" className={`${chip} text-xs`} onClick={() => onTailor(job, fit?.lane.id)}>
                            Tailor resume
                          </button>
                        )}
                        <button type="button" className={`${chip} text-xs`} disabled={tracked?.has(job.id)} onClick={() => saveToTracker(vault, { ...job, lane: fit?.lane.name })}>
                          {tracked?.has(job.id) ? "In your tracker" : "Save to tracker"}
                        </button>
                        {fit &&
                          ([["Good fit", true], ["Not for me", false]] as const).map(([text, good]) => (
                            <button key={text} type="button" className={`${chip} text-xs`} aria-pressed={answers.get(`${fit.lane.id}|${job.id}`) === good} onClick={() => answer(job, fit, good)}>
                              {text}
                            </button>
                          ))}
                        {fit && <Why fit={fit} skills={job.skills} lanes={facts ?? []} learned={weights.has(fit.lane.id)} />}
                      </div>
                      {asking === job.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-bg p-2 text-xs" role="group" aria-label="Did you apply?">
                          <span className="font-medium">Did you apply?</span>
                          {!!lanes?.length && (
                            <select className={`${field} py-1 text-xs`} aria-label="Resume you used" value={usedResume} onChange={(e) => setUsedResume(e.target.value)}>
                              {lanes.map((l) => (
                                <option key={l.id} value={l.name}>{l.name}</option>
                              ))}
                            </select>
                          )}
                          <button type="button" className={`${chip} text-xs`} onClick={() => void markApplied(vault, { ...job, lane: usedResume }).then(() => setAsking(""))}>
                            Yes, add to tracker
                          </button>
                          <button type="button" className="text-muted underline" onClick={() => setAsking("")}>Not yet</button>
                        </div>
                      )}
                      {checked && <p className="text-xs text-muted">Still open, checked {ago(Date.parse(checked), feed.at)}</p>}
                    </div>
                  </Card>
                </li>
              );
            })}
        </ul>
        {!loading && !labelling && results.length > limit && <Button onClick={() => setLimit((n) => n + 30)}>Show more</Button>}
      </div>
    </section>
  );
}

/** The company's initials on a colour of its own, so a list is easy to scan without loading anyone's logo. */
function Logo({ company }: { company: string }) {
  let hash = 0;
  for (const c of company) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const initials = company.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg text-sm font-semibold text-white" style={{ background: `oklch(0.6 0.12 ${hash % 360})` }}>
      {initials || "?"}
    </div>
  );
}

/** The match score as a ring, the way job boards show it. */
function Score({ value, lane }: { value: number; lane?: string }) {
  const tone = value >= 60 ? "var(--good)" : value >= 40 ? "var(--warn)" : "var(--muted)";
  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5" aria-label={`${value} match${lane ? ` with ${lane}` : ""}`} role="img">
      <div className="grid size-12 place-items-center rounded-full" style={{ background: `conic-gradient(${tone} ${value * 3.6}deg, var(--line) 0)` }}>
        <div className="grid size-9 place-items-center rounded-full bg-surface text-sm font-semibold">{value}</div>
      </div>
      <span className="max-w-20 truncate text-[10px] uppercase tracking-wide text-muted">{lane ?? "match"}</span>
    </div>
  );
}

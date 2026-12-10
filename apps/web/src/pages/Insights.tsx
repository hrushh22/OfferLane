import { useEffect, useMemo, useState } from "react";
import { Card } from "../components/ui/card";
import { loadFeed, windows } from "../lib/feed";
import { KINDS, percent, summarize, type Bar } from "../lib/insights";
import type { Job } from "@offerlane/schema";

const chip = "rounded-full border border-line px-3 py-1 text-sm aria-pressed:bg-accent aria-pressed:text-accent-text";
const month = windows.find((w) => w.id === "30d")!;
const number = (n: number) => n.toLocaleString("en-US");
const money = (n: number) => `$${Math.round(n / 1000)}K`;

function Chart({ title, bars, note }: { title: string; bars: Bar[]; note?: string }) {
  const most = Math.max(1, ...bars.map((b) => b.count));
  return (
    <Card className="space-y-3">
      <h2 className="font-medium">{title}</h2>
      {note && <p className="text-xs text-muted">{note}</p>}
      {bars.some((b) => b.count) ? (
        <ul aria-label={title} className="space-y-2">
          {bars.map((b) => (
            <li key={b.label} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{b.label}</span>
                <span className="text-muted">{number(b.count)}</span>
              </div>
              <div aria-hidden="true" className="h-2 rounded-full bg-line">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${(100 * b.count) / most}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing to show.</p>
      )}
    </Card>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </Card>
  );
}

export function Insights() {
  const [feed, setFeed] = useState<{ jobs: Job[]; at: number }>();
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState("");

  useEffect(() => {
    let live = true;
    loadFeed(import.meta.env.BASE_URL, month)
      .then((data) => live && setFeed({ jobs: data.jobs, at: Date.now() }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const view = useMemo(() => feed && summarize(feed.jobs, feed.at, kind), [feed, kind]);

  return (
    <section aria-label="Insights" className="space-y-4">
      {failed ? (
        <p role="alert" className="text-sm text-warn">The job feed isn't available right now.</p>
      ) : !view ? (
        <p role="status" className="text-sm text-muted">Loading the job market…</p>
      ) : (
        <>
          <p className="text-sm text-muted">Open jobs posted in the last 30 days, counted on your device.</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of role">
            {[{ id: "", label: "All roles" }, ...KINDS].map((k) => (
              <button key={k.id} type="button" className={chip} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Openings" value={number(view.total)} />
            <Stat label="New in last 24 hours" value={number(view.newToday)} />
            <Stat
              label="Typical salary range"
              value={view.salary ? `${money(view.salary.low)}–${money(view.salary.high)}` : "Not stated"}
              note={`${percent(view.salary?.count ?? 0, view.total)}% of ads state a salary. Median low and high, US dollars a year.`}
            />
            <Stat label="Employer files H-1B" value={`${percent(view.h1b, view.total)}%`} note="10 or more certified filings in FY2026 (US Dept of Labor)." />
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Openings by kind of role" bars={view.kinds} note="Always shows every kind." />
            <Chart title="Openings by level" bars={view.levels} />
            <Chart title="Skills asked most" bars={view.skills} />
            <Chart title="Companies hiring most" bars={view.companies} />
            <Chart title="Visa wording in ads" bars={view.visa} note="Read from each ad's wording; check the ad itself." />
          </div>
        </>
      )}
    </section>
  );
}

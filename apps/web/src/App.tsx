import type { Job } from "@offerlane/schema";
import { lazy, Suspense, useState } from "react";
import { ApiStatus } from "./components/ApiStatus";
import { Vault } from "./lib/vault/db";
import { Feed } from "./pages/Feed";
import { Insights } from "./pages/Insights";
import { Profile } from "./pages/Profile";
import { Tailor } from "./pages/Tailor";
import { Tracker } from "./pages/Tracker";

// The interview page brings in the 3D library, so it loads only when opened.
const Interview = lazy(() => import("./pages/Interview").then((m) => ({ default: m.Interview })));
const vault = new Vault();
const views = ["profile", "jobs", "tailor", "tracker", "interview", "insights"] as const;

export function App() {
  const [view, setView] = useState<(typeof views)[number]>("profile");
  const [tailoring, setTailoring] = useState<{ key: string; laneId?: string; text: string }>();
  const tailor = (job: Job, laneId?: string) => {
    const lines = [`${job.title} at ${job.company}`, job.location, job.url, job.skills.length ? `Skills named in the ad: ${job.skills.join(", ")}` : ""];
    const text = `${lines.filter(Boolean).join("\n")}\n\nPaste the full job description here, from the company's page, so every keyword counts.`;
    setTailoring({ key: job.id, laneId, text });
    setView("tailor");
  };
  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div className="flex items-center gap-3">
          <div aria-hidden className="grid size-9 place-items-center rounded-lg bg-accent text-sm font-bold text-accent-text">OL</div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">OfferLane</h1>
            <p className="text-xs text-muted">Free, open-source job hunting. Your resumes stay in your browser.</p>
          </div>
        </div>
      <nav className="flex flex-wrap gap-1.5" aria-label="Views">
        {views.map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => setView(v)}
            className="rounded-full px-4 py-2 text-sm font-medium capitalize text-muted hover:text-text aria-[current=page]:bg-accent aria-[current=page]:text-accent-text"
          >
            {v}
          </button>
        ))}
      </nav>
      </header>
      <div className="mt-6">
        {view === "jobs" ? <Feed vault={vault} onTailor={tailor} /> : view === "tailor" ? <Tailor key={tailoring?.key} vault={vault} start={tailoring} /> : view === "tracker" ? <Tracker vault={vault} /> : view === "insights" ? <Insights /> : view === "interview" ? <Suspense fallback={<p className="text-sm text-muted">Loading the interview room…</p>}><Interview vault={vault} /></Suspense> : <Profile vault={vault} />}
      </div>
      {import.meta.env.VITE_API_BASE && (
        <div className="mt-4">
          <ApiStatus base={import.meta.env.VITE_API_BASE} />
        </div>
      )}
      <footer className="mt-10 text-sm text-muted">
        <a className="underline" href="https://github.com/hrushh22/OfferLane">
          Source on GitHub
        </a>{" "}
        · MIT licence
      </footer>
    </main>
  );
}

import { useState } from "react";
import { ApiStatus } from "./components/ApiStatus";
import { Vault } from "./lib/vault/db";
import { Feed } from "./pages/Feed";
import { Profile } from "./pages/Profile";
import { Tailor } from "./pages/Tailor";
import { Tracker } from "./pages/Tracker";

const vault = new Vault();

export function App() {
  const [view, setView] = useState<"profile" | "jobs" | "tailor" | "tracker">("profile");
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
        {(["profile", "jobs", "tailor", "tracker"] as const).map((v) => (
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
        {view === "jobs" ? <Feed vault={vault} /> : view === "tailor" ? <Tailor vault={vault} /> : view === "tracker" ? <Tracker vault={vault} /> : <Profile vault={vault} />}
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
        · MIT licence · Coming next: interview practice with feedback
      </footer>
    </main>
  );
}

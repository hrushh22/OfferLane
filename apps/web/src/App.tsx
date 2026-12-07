import { useState } from "react";
import { ApiStatus } from "./components/ApiStatus";
import { Badge } from "./components/ui/badge";
import { Card } from "./components/ui/card";
import { Vault } from "./lib/vault/db";
import { Feed } from "./pages/Feed";
import { Lanes } from "./pages/Lanes";
import { Tailor } from "./pages/Tailor";
import { Tracker } from "./pages/Tracker";

const vault = new Vault();

const areas = [
  ["Autofill", "Fill application forms from your resume, without submitting for you."],
  ["Interview", "Practise with feedback, then run a final mock."],
] as const;

export function App() {
  const [view, setView] = useState<"resumes" | "jobs" | "tailor" | "tracker">("resumes");
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">OfferLane</h1>
      <p className="mt-2 text-muted">A free, open-source job-hunt portal. It is being built in the open.</p>
      <nav className="mt-6 flex gap-2" aria-label="Views">
        {(["resumes", "jobs", "tailor", "tracker"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => setView(v)}
            className="rounded-lg border border-line px-4 py-2 text-sm font-medium capitalize aria-[current=page]:bg-accent aria-[current=page]:text-accent-text"
          >
            {v}
          </button>
        ))}
      </nav>
      <div className="mt-4">
        {view === "jobs" ? <Feed vault={vault} /> : view === "tailor" ? <Tailor vault={vault} /> : view === "tracker" ? <Tracker vault={vault} /> : <Lanes vault={vault} demo />}
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {areas.map(([title, text]) => (
          <li key={title}>
            <Card className="h-full">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">{title}</h2>
                <Badge>Planned</Badge>
              </div>
              <p className="mt-2 text-sm text-muted">{text}</p>
            </Card>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <ApiStatus base={import.meta.env.VITE_API_BASE ?? ""} />
      </div>
      <footer className="mt-10 text-sm text-muted">
        <a className="underline" href="https://github.com/hrushh22/OfferLane">
          Source on GitHub
        </a>{" "}
        · MIT licence
      </footer>
    </main>
  );
}

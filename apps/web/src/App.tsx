import { ApiStatus } from "./components/ApiStatus";
import { Badge } from "./components/ui/badge";
import { Card } from "./components/ui/card";
import { Vault } from "./lib/vault/db";
import { Lanes } from "./pages/Lanes";

const vault = new Vault();

const areas = [
  ["Feed", "Fresh jobs from public company boards, matched to the lane you pick."],
  ["Tailor", "Adapt a resume to a job description, using only facts you can back up."],
  ["Interview", "Practise with feedback, then run a final mock."],
] as const;

export function App() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">OfferLane</h1>
      <p className="mt-2 text-muted">A free, open-source job-hunt portal. It is being built in the open.</p>
      <div className="mt-8">
        <Lanes vault={vault} demo />
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-3">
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

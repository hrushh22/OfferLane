import type { Lane } from "@offerlane/schema";
import { Button } from "../components/ui/button";
import type { Vault } from "../lib/vault/db";
import { deleteLane } from "../lib/vault/ingest";

const field = "mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-text";
const list = (text: string, separator: RegExp) => text.split(separator).map((s) => s.trim()).filter(Boolean);

/** Fields save when focus leaves them. */
export function LaneSettings({ vault, lane }: { vault: Vault; lane: Lane }) {
  const save = (change: Partial<Lane>) => void vault.lanes.update(lane.id, change);
  const toggle = (name: "remote" | "needsSponsorship" | "newGrad", label: string) => (
    <label className="flex items-center gap-1.5">
      <input type="checkbox" checked={lane.filters[name]} onChange={(e) => save({ filters: { ...lane.filters, [name]: e.target.checked } })} />
      {label}
    </label>
  );
  return (
    <details key={lane.id} className="text-sm">
      <summary className="cursor-pointer text-muted">Lane settings</summary>
      <div className="mt-3 space-y-3 text-muted">
        <label className="block">
          Name
          <input className={field} defaultValue={lane.name} onBlur={(e) => e.target.value.trim() && save({ name: e.target.value.trim() })} />
        </label>
        <label className="block">
          Target job titles, separated by commas
          <input className={field} defaultValue={lane.targetTitles.join(", ")} onBlur={(e) => save({ targetTitles: list(e.target.value, /,/) })} />
        </label>
        <label className="block">
          Locations, separated by semicolons
          <input className={field} defaultValue={lane.filters.locations.join("; ")} onBlur={(e) => save({ filters: { ...lane.filters, locations: list(e.target.value, /;/) } })} />
        </label>
        <label className="block">
          Tailoring rules, one per line
          <textarea className={field} rows={3} defaultValue={lane.rules.join("\n")} onBlur={(e) => save({ rules: list(e.target.value, /\n/) })} />
        </label>
        <div className="flex flex-wrap gap-4">
          {toggle("remote", "Remote is fine")}
          {toggle("needsSponsorship", "I need visa sponsorship")}
          {toggle("newGrad", "New-graduate roles")}
        </div>
        <Button onClick={() => window.confirm(`Delete the lane "${lane.name}"?`) && void deleteLane(vault, lane.id)}>Delete lane</Button>
      </div>
    </details>
  );
}

import { useEffect, useState } from "react";
import { checkApi, type ApiState } from "../lib/health";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const labels = {
  unconfigured: ["neutral", "Not connected", "This build has no API address."],
  checking: ["warn", "Waking the server", "A sleeping free server takes about 30 seconds."],
  up: ["good", "Online", ""],
  down: ["warn", "Unreachable", "The rest of the site keeps working."],
} as const;

export function ApiStatus({ base }: { base: string }) {
  const [state, setState] = useState<ApiState>(base ? { kind: "checking" } : { kind: "unconfigured" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    checkApi(base).then((next) => live && setState(next));
    return () => {
      live = false;
    };
  }, [base, attempt]);

  const [tone, label, note] = labels[state.kind];
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <div role="status">
        <div className="flex items-center gap-2">
          <h2 className="font-medium">API</h2>
          <Badge tone={tone}>{label}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">
          {state.kind === "up" ? `Version ${state.health.version}, commit ${state.health.commit.slice(0, 7)}` : note}
        </p>
      </div>
      {state.kind === "down" && (
        <Button
          onClick={() => {
            setState({ kind: "checking" });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      )}
    </Card>
  );
}

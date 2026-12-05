import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

const tones = { neutral: "text-muted", good: "text-good", warn: "text-warn" } as const;

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full border border-line px-2.5 py-0.5 text-xs font-medium", tones[tone], className)}
      {...props}
    />
  );
}

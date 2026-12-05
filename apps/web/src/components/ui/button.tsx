import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export function Button({ className, type = "button", ...props }: ComponentProps<"button">) {
  return (
    <button
      type={type}
      className={cn(
        "rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-text hover:opacity-90",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

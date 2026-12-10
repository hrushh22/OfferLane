import { useEffect, useRef, useState } from "react";
import type { Mood } from "./scene";

/** The 3D interviewer, or a flat drawing where WebGL is not available. */
export function Avatar({ mood, className }: { mood: Mood; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(mood);
  const [flat, setFlat] = useState(false);
  current.current = mood;

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let gone = false;
    import("./scene")
      .then(({ mountInterviewer }) => {
        if (gone || !host.current) return;
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        dispose = mountInterviewer(host.current, () => current.current, reduced, () => setFlat(true));
      })
      .catch(() => !gone && setFlat(true));
    return () => {
      gone = true;
      dispose?.();
    };
  }, []);

  return (
    <div role="img" aria-label={`Interviewer, ${mood}`} className={className ? `relative overflow-hidden bg-surface ${className}` : "relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-line bg-surface"}>
      <div ref={host} className="absolute inset-0" />
      {flat && (
        <svg viewBox="0 0 200 150" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full bg-surface text-muted" aria-hidden="true">
          <path d="M45 150c0-38 20-52 55-52s55 14 55 52z" fill="#27334a" />
          <path d="M86 100l14 34 14-34z" fill="#eef0f3" />
          <ellipse cx="100" cy="62" rx="26" ry="33" fill="#c98f6e" />
          <path d="M73 60c-4-44 58-44 54 0-6-20-16-18-27-19s-23 3-27 19z" fill="#2c1e17" />
          <circle cx="90" cy="60" r="2.6" fill="#2c1e17" />
          <circle cx="110" cy="60" r="2.6" fill="#2c1e17" />
          <ellipse cx="100" cy="78" rx="8" ry={mood === "speaking" ? 4 : 1.2} fill="#7a3b34" />
        </svg>
      )}
      {mood !== "idle" && <span className="absolute bottom-2 left-2 rounded-full bg-surface/85 px-2.5 py-0.5 text-xs text-muted">{mood === "speaking" ? "Speaking" : "Listening"}</span>}
    </div>
  );
}

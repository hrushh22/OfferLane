import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../components/ui/button";
import { Avatar } from "./Avatar";
import type { useCamera } from "./useCamera";

const DARK = "border border-white/25 bg-white/10 text-white hover:bg-white/20";

function Clock() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="tabular-nums" aria-label="Time elapsed">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

// Older Safari only has the prefixed names. iPhones have neither: the room still covers the page.
type Screen = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type Fillable = HTMLElement & { webkitRequestFullscreen?: () => void };

const filled = () => Boolean(document.fullscreenElement ?? (document as Screen).webkitFullscreenElement);
const canFill = () => "requestFullscreen" in document.documentElement || "webkitRequestFullscreen" in document.documentElement;

/** Takes the whole screen where the browser allows it. Call from a click. */
export function enterFullscreen() {
  const page = document.documentElement as Fillable;
  if (page.requestFullscreen) void page.requestFullscreen().catch(() => {});
  else page.webkitRequestFullscreen?.();
}

export function exitFullscreen() {
  if (!filled()) return;
  if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
  else (document as Screen).webkitExitFullscreen?.();
}

function FullscreenButton() {
  const [on, setOn] = useState(filled);
  useEffect(() => {
    const update = () => setOn(filled());
    const events = ["fullscreenchange", "webkitfullscreenchange"];
    events.forEach((e) => document.addEventListener(e, update));
    return () => events.forEach((e) => document.removeEventListener(e, update));
  }, []);
  if (!canFill()) return null;
  return (
    <Button className={DARK} onClick={on ? exitFullscreen : enterFullscreen}>
      {on ? "Exit full screen" : "Full screen"}
    </Button>
  );
}

interface Props {
  progress: string;
  speaking: boolean;
  listening: boolean;
  caption: string; // what the interviewer is saying
  spoken: number; // how much of it has been said, in characters
  heard: string; // your answer as the microphone hears it
  camera: ReturnType<typeof useCamera>;
  muted: boolean;
  onMute: () => void;
  onLeave: () => void;
  panel?: ReactNode; // feedback, shown over the room
  children: ReactNode; // answer controls
}

/** A video-call style interview: the interviewer fills the screen, captions run along the bottom. */
export function Room({ progress, speaking, listening, caption, spoken, heard, camera, muted, onMute, onLeave, panel, children }: Props) {
  const on = !!camera.stream || camera.starting;
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white" role="dialog" aria-modal="true" aria-label="Interview room">
      <div className="relative min-h-0 flex-1">
        <Avatar mood={speaking ? "speaking" : listening ? "listening" : "idle"} className="h-full w-full" />
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent p-3 text-sm">
          <span>
            {progress} · <Clock />
          </span>
          <span className="flex flex-wrap justify-end gap-2">
            <FullscreenButton />
            <Button className={DARK} aria-pressed={muted} onClick={onMute}>
              {muted ? "Unmute voice" : "Mute voice"}
            </Button>
            <Button className={DARK} aria-pressed={on} onClick={on ? camera.turnOff : camera.turnOn}>
              {on ? "Camera off" : "Camera on"}
            </Button>
            <Button className="bg-red-600 text-white" onClick={onLeave}>
              End interview
            </Button>
          </span>
        </div>
        {!camera.stream && camera.status && <p className="absolute right-3 bottom-3 max-w-56 rounded-md bg-black/70 px-2 py-1 text-xs">{camera.status}</p>}
        {camera.stream && (
          <div className="absolute right-3 bottom-3 w-32 sm:w-56">
            <video
              className="w-full -scale-x-100 rounded-lg border border-white/30 shadow-lg"
              aria-label="Your camera"
              autoPlay
              muted
              playsInline
              ref={(video) => {
                if (video && video.srcObject !== camera.stream) video.srcObject = camera.stream!;
              }}
            />
            {(camera.hint || camera.status) && <p className="mt-1 rounded-md bg-black/70 px-2 py-1 text-center text-xs">{camera.status || camera.hint}</p>}
          </div>
        )}
        {panel && <div className="absolute top-16 left-3 max-h-[calc(100%-5rem)] w-[min(28rem,calc(100%-1.5rem))] overflow-auto rounded-xl bg-surface p-4 text-text shadow-xl">{panel}</div>}
      </div>
      <div className="max-h-[45vh] space-y-2 overflow-auto border-t border-white/10 px-4 py-3">
        <p className="mx-auto max-w-3xl text-center text-lg leading-snug" aria-live="polite">
          <span className="sr-only">Interviewer: </span>
          {caption.slice(0, spoken)}
          <span className="text-white/45">{caption.slice(spoken)}</span>
        </p>
        {heard && (
          <p className="mx-auto max-w-3xl text-center text-sm text-sky-300">
            <span className="font-medium">You: </span>
            {heard}
          </p>
        )}
        <div className="mx-auto max-w-3xl">{children}</div>
      </div>
    </div>
  );
}

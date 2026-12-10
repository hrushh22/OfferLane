// Body language from landmarks found on this device: where you look, how you sit and how much you move.
// These are simple geometric checks, useful as practice hints, not a judgement of the person.

export interface Point {
  x: number; // 0 to 1 across the frame
  y: number; // 0 to 1 down the frame
}

export interface Frame {
  face?: Point[]; // face mesh, 478 points
  shapes?: Record<string, number>; // face blendshapes, 0 to 1
  pose?: Point[]; // body pose, 33 points
  aspect: number; // width divided by height
}

export const CHECKS = ["eyes", "upright", "level", "centred", "still"] as const;
export type Check = (typeof CHECKS)[number];

export const CHECK_LABELS: Record<Check, string> = {
  eyes: "Eye contact",
  upright: "Sitting up",
  level: "Level shoulders",
  centred: "Centred in frame",
  still: "Steadiness",
};

const HINTS: Record<Check, string> = {
  eyes: "Look towards the camera",
  upright: "Sit up a little",
  level: "Level your shoulders",
  centred: "Move to the middle of the frame",
  still: "Try to stay still",
};

export interface BodySummary {
  seconds: number;
  scores: Partial<Record<Check, number>>; // percentage of the time each check passed
  smiled: number; // percentage of the time smiling
  tips: string[];
}

const avg = (s: Record<string, number>, name: string) => ((s[`${name}Left`] ?? 0) + (s[`${name}Right`] ?? 0)) / 2;

/** Whether the head and eyes point at the screen. Looking a little down is normal with a webcam above it. */
export function looksAtCamera(face: Point[], shapes: Record<string, number>): boolean {
  const [nose, a, b] = [face[1], face[33], face[263]];
  if (!nose || !a || !b) return false;
  const yaw = (nose.x - (a.x + b.x) / 2) / (Math.abs(b.x - a.x) || 1);
  const sideways = Math.max(((shapes.eyeLookOutLeft ?? 0) + (shapes.eyeLookInRight ?? 0)) / 2, ((shapes.eyeLookInLeft ?? 0) + (shapes.eyeLookOutRight ?? 0)) / 2);
  return Math.abs(yaw) < 0.22 && sideways < 0.5 && avg(shapes, "eyeLookUp") < 0.45 && avg(shapes, "eyeLookDown") < 0.65;
}

export class Meter {
  private tall = 0; // the tallest neck seen: how you sit when upright
  private last?: Point;
  private passed = new Map<Check, [number, number]>();
  private smiles = 0;
  private frames = 0;
  private started = 0;
  private ended = 0;

  /** Forgets the counts for a new answer. The upright posture stays calibrated. */
  reset(): void {
    this.passed.clear();
    this.smiles = this.frames = this.started = this.ended = 0;
  }

  /** Records one video frame and returns what to fix right now, if anything. */
  add(frame: Frame, at: number): string {
    const failed: Check[] = [];
    const count = (check: Check, ok: boolean) => {
      const [yes, all] = this.passed.get(check) ?? [0, 0];
      this.passed.set(check, [yes + Number(ok), all + 1]);
      if (!ok) failed.push(check);
    };
    this.started ||= at;
    this.ended = at;
    const { face, shapes, pose, aspect } = frame;
    if (face && shapes) {
      this.frames++;
      count("eyes", looksAtCamera(face, shapes));
      if (avg(shapes, "mouthSmile") > 0.35) this.smiles++;
    }
    const [nose, left, right] = [pose?.[0], pose?.[11], pose?.[12]];
    if (nose && left && right) {
      const dx = Math.abs(left.x - right.x) * aspect;
      const mid = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
      const neck = (mid.y - nose.y) / (dx || 1);
      this.tall = Math.max(this.tall, neck);
      count("upright", neck > this.tall * 0.82);
      count("level", Math.abs(Math.atan2(left.y - right.y, dx)) < (6 * Math.PI) / 180);
      count("centred", mid.x > 0.3 && mid.x < 0.7);
      if (this.last) count("still", Math.hypot((mid.x - this.last.x) * aspect, mid.y - this.last.y) < dx * 0.08);
      this.last = mid;
    }
    if (!face && !pose) return "I can't see you";
    return failed[0] ? HINTS[failed[0]] : "";
  }

  summary(): BodySummary | undefined {
    if (this.passed.size === 0) return undefined;
    const scores: BodySummary["scores"] = {};
    for (const [check, [yes, all]] of this.passed) scores[check] = Math.round((100 * yes) / all);
    const tips = CHECKS.filter((c) => (scores[c] ?? 100) < 70).map((c) => HINTS[c]);
    return { seconds: Math.round((this.ended - this.started) / 1000), scores, smiled: this.frames ? Math.round((100 * this.smiles) / this.frames) : 0, tips };
  }
}

export function bodyText(summary: BodySummary): string {
  const parts = CHECKS.filter((c) => summary.scores[c] !== undefined).map((c) => `${CHECK_LABELS[c]} ${summary.scores[c]}%`);
  return [...parts, `Smiling ${summary.smiled}%`].join(", ");
}

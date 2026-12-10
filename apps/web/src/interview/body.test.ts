import { describe, expect, it } from "vitest";
import { Meter, type Frame, type Point } from "./body";

const points = (set: Record<number, Point>) => Array.from({ length: 478 }, (_, i) => set[i] ?? { x: 0.5, y: 0.5 });
const frame = (over: { nose?: number; shoulderY?: number } = {}): Frame => ({
  aspect: 4 / 3,
  shapes: {},
  face: points({ 1: { x: over.nose ?? 0.5, y: 0.45 }, 33: { x: 0.45, y: 0.4 }, 263: { x: 0.55, y: 0.4 } }),
  pose: points({ 0: { x: 0.5, y: 0.4 }, 11: { x: 0.65, y: over.shoulderY ?? 0.7 }, 12: { x: 0.35, y: over.shoulderY ?? 0.7 } }),
});

describe("body language", () => {
  it("passes someone facing the camera and sitting up", () => {
    const meter = new Meter();
    expect(meter.add(frame(), 1000)).toBe("");
    expect(meter.add(frame(), 3000)).toBe("");
    expect(meter.summary()).toMatchObject({ seconds: 2, scores: { eyes: 100, upright: 100, level: 100, still: 100 }, tips: [] });
  });

  it("notices a turned head and a slouch, and keeps the calibration after a reset", () => {
    const meter = new Meter();
    meter.add(frame(), 1);
    meter.reset();
    expect(meter.add(frame({ nose: 0.56 }), 2)).toBe("Look towards the camera");
    meter.add(frame({ nose: 0.56, shoulderY: 0.55 }), 3);
    expect(meter.summary()?.scores).toMatchObject({ eyes: 0, upright: 50 });
  });

  it("has nothing to report without a person", () => {
    const meter = new Meter();
    expect(meter.add({ aspect: 1 }, 1)).toBe("I can't see you");
    expect(meter.summary()).toBeUndefined();
  });
});

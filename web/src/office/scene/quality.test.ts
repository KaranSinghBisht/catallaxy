import { describe, expect, it } from "vitest";
import { MAX_REVERSALS, START, stepQuality, type QualityState } from "./quality";

const run = (steps: readonly (-1 | 1)[], from: QualityState = START): QualityState => steps.reduce(stepQuality, from);

describe("stepQuality", () => {
  it("stays high however often a fast machine is asked to step up", () => {
    const after = run(Array.from({ length: 200 }, () => 1 as const));
    expect(after).toEqual(START);
  });

  it("steps down and back up with the frame rate", () => {
    expect(run([-1]).quality).toBe("medium");
    expect(run([-1, -1]).quality).toBe("low");
    expect(run([-1, -1, -1]).quality).toBe("low");
    expect(run([-1, 1]).quality).toBe("high");
  });

  it("settles on low once the quality has reversed too often, and stays there", () => {
    const wobble = Array.from({ length: MAX_REVERSALS + 2 }, (_, index) => (index % 2 === 0 ? -1 : 1) as -1 | 1);
    const settled = run(wobble);
    expect(settled.quality).toBe("low");
    expect(run([1, 1, 1], settled).quality).toBe("low");
  });

  it("does not count a refused step as a reversal", () => {
    const after = run([1, -1, 1, 1, 1, -1, 1]);
    expect(after.reversals).toBe(3);
    expect(after.quality).toBe("high");
  });
});

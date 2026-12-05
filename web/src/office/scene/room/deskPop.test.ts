import { describe, expect, it } from "vitest";
import { newSpring, occupiedSlots, stepSpring } from "./deskPop";

function run(standing: boolean, seconds: number, start = 0): number[] {
  const spring = newSpring(start);
  const values: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    stepSpring(spring, standing, 1 / 60);
    values.push(spring.value);
  }
  return values;
}

describe("a desk's spring", () => {
  it("pops up past full size, then settles at exactly 1", () => {
    const values = run(true, 1.5);
    expect(Math.max(...values)).toBeGreaterThan(1.05);
    expect(Math.max(...values)).toBeLessThan(1.3);
    expect(values.at(-1)).toBe(1);
  });

  it("sinks without bouncing and ends at exactly 0", () => {
    const values = run(false, 1.5, 1);
    for (const value of values) expect(value).toBeGreaterThanOrEqual(0);
    expect(values.at(-1)).toBe(0);
  });

  it("does nothing when the desk is already where it should be", () => {
    expect(stepSpring(newSpring(1), true, 1 / 60)).toBe(false);
    expect(stepSpring(newSpring(0), false, 1 / 60)).toBe(false);
  });

  it("stays stable over a long, stalled frame", () => {
    const spring = newSpring(0);
    stepSpring(spring, true, 5);
    expect(Number.isFinite(spring.value)).toBe(true);
    expect(spring.value).toBeLessThan(1.4);
  });
});

describe("occupiedSlots", () => {
  it("lists the desks of the minds present, skipping minds without a desk", () => {
    const slots = new Map([["m1", 3], ["m2", 7]]);
    expect([...occupiedSlots(["m1", "m2", "m9"], (id) => slots.get(id))].sort()).toEqual([3, 7]);
  });
});

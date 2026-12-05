import { describe, expect, it } from "vitest";
import { NO_INSETS } from "../../safeArea";
import { easeInsets } from "./insets";

const PANELS = { top: 90, right: 270, bottom: 50, left: 255 };

describe("easing the insets", () => {
  it("slides to the panels' insets in about 0.4 s and settles exactly", () => {
    let insets = NO_INSETS;
    for (let i = 0; i < 12; i++) insets = easeInsets(insets, PANELS, 1 / 60);
    expect(insets.left).toBeGreaterThan(100);
    expect(insets.left).toBeLessThan(PANELS.left);
    for (let i = 0; i < 30; i++) insets = easeInsets(insets, PANELS, 1 / 60);
    expect(insets).toEqual(PANELS);
  });

  it("jumps with reduced motion, and returns the same object once there", () => {
    const there = easeInsets(NO_INSETS, PANELS, Infinity);
    expect(there).toEqual(PANELS);
    expect(easeInsets(there, PANELS, 1 / 60)).toBe(there);
  });
});

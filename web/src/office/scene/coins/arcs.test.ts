import { describe, expect, it } from "vitest";
import type { Vec3 } from "../layout";
import { arcPoint, coinUnit, flightEase, FOUNDER_STACK, MAX_STACK, stackHeight, streamLength, trailProgress } from "./arcs";

describe("coins on the floor", () => {
  it("stacks a founder's starting wealth FOUNDER_STACK coins high, whatever the run started with", () => {
    const unit = coinUnit({ m01: 50_000_000, m02: 50_000_000 });
    expect(stackHeight(50_000_000, unit)).toBe(FOUNDER_STACK);
    expect(stackHeight(25_000_000, unit)).toBe(FOUNDER_STACK / 2);
    expect(coinUnit({})).toBeGreaterThan(0);
  });

  it("shows one coin for any wealth at all, none for nothing, and stops at MAX_STACK", () => {
    const unit = 6_250_000;
    expect(stackHeight(1, unit)).toBe(1);
    expect(stackHeight(0, unit)).toBe(0);
    expect(stackHeight(-5, unit)).toBe(0);
    expect(stackHeight(10 ** 12, unit)).toBe(MAX_STACK);
    expect(stackHeight(Number.NaN, unit)).toBe(0);
  });

  it("draws a bigger payment as a longer stream of up to four coins", () => {
    expect(streamLength(1, 6_250_000)).toBe(1);
    expect(streamLength(13_000_000, 6_250_000)).toBe(2);
    expect(streamLength(10 ** 10, 6_250_000)).toBe(4);
  });

  it("flies from one party to the other along an arc above both", () => {
    const from: Vec3 = [-12, 1.3, -4];
    const to: Vec3 = [3, 0.8, 2];
    expect(arcPoint(from, to, 0)).toEqual(from);
    const end = arcPoint(from, to, 1);
    to.forEach((value, axis) => expect(end[axis]).toBeCloseTo(value));
    const middle = arcPoint(from, to, 0.5);
    expect(middle[1]).toBeGreaterThan(Math.max(from[1], to[1]) + 1);
    expect(flightEase(0.5)).toBe(0.5);
  });

  it("trails the coins of one payment behind its head, and holds back those not yet out", () => {
    expect(trailProgress(0.5, 0)).toBe(0.5);
    expect(trailProgress(0.5, 2)).toBeCloseTo(0.36);
    expect(trailProgress(0.05, 1)).toBeNull();
    expect(trailProgress(1.2, 0)).toBe(1);
  });
});

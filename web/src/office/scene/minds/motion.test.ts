import { describe, expect, it } from "vitest";
import type { Pose } from "../../timeline/now";
import { FIXTURE_POSES } from "../fixture";
import { motionFor, REST, seedOf, smooth, type Motion } from "./motion";

const at = (pose: Pose, progress: number, t = 1.3, seed = 0.4): Motion => motionFor(pose, progress, t, seed);

describe("the minds' poses", () => {
  it("returns finite, bounded offsets for every pose, progress and clock", () => {
    for (const pose of FIXTURE_POSES) {
      for (let p = -0.2; p <= 1.2; p += 0.05) {
        for (const t of [0, 0.37, 5.1, 1234.5]) {
          const motion = at(pose, p, t);
          for (const value of Object.values(motion)) expect(Number.isFinite(value)).toBe(true);
          expect(motion.opacity).toBeGreaterThanOrEqual(0);
          expect(motion.opacity).toBeLessThanOrEqual(1);
          expect(motion.travel).toBeGreaterThanOrEqual(0);
          expect(motion.travel).toBeLessThanOrEqual(1);
          expect(Math.abs(motion.y)).toBeLessThan(0.7);
          expect(motion.squash).toBeGreaterThan(0.8);
          expect(motion.squash).toBeLessThan(1.25);
        }
      }
    }
  });

  it("idles in place, breathing, with nothing held up", () => {
    const idle = at("idle", 0.5);
    expect(Math.abs(idle.y)).toBeLessThan(0.02);
    expect([idle.paddle, idle.box, idle.glow, idle.dots]).toEqual([0, 0, 0, 0]);
    expect(idle.travel).toBe(1);
  });

  it("tilts its head and shows the dots while thinking", () => {
    const thinking = at("thinking", 0.5);
    expect(Math.abs(thinking.headTilt)).toBeGreaterThan(0.2);
    expect(thinking.dots).toBe(1);
    expect(at("thinking", 0).dots).toBe(0);
  });

  it("sits up with its ring lit when awake, and raises its paddle to bid", () => {
    expect(at("awake", 0.5).glow).toBe(1);
    expect(at("awake", 0.5).y).toBeGreaterThan(0.03);
    expect(at("bidding", 0).paddle).toBe(0);
    expect(at("bidding", 0.5).paddle).toBe(1);
    expect(at("bidding", 0.5).armR).toBeGreaterThan(2.5);
  });

  it("turns to its lit monitor to act, and leans into the keyboard to write", () => {
    const acting = at("acting", 0.5);
    expect(acting.turn).toBeLessThan(-0.4);
    expect(acting.screen).toBe(1);
    const writing = at("writing", 0.5);
    expect(writing.lean).toBeGreaterThan(0.15);
    expect(writing.headNod).toBeGreaterThan(0.2);
  });

  it("jumps when cheering and lands by the end; sags when slumped", () => {
    expect(at("cheering", 0.25).y).toBeGreaterThan(0.4);
    expect(Math.abs(at("cheering", 1).y)).toBeLessThan(0.02);
    const slumped = at("slumped", 1);
    expect(slumped.lean).toBeGreaterThan(0.25);
    expect(slumped.squash).toBeLessThan(0.9);
  });

  it("walks out of the lift to its desk when arriving, and back with a box when leaving", () => {
    expect(at("arriving", 0)).toMatchObject({ travel: 0, opacity: 0 });
    expect(at("arriving", 1)).toMatchObject({ travel: 1, opacity: 1 });
    expect(at("leaving", 0).travel).toBe(1);
    expect(at("leaving", 0.5).box).toBe(1);
    expect(at("leaving", 1)).toMatchObject({ travel: 0, opacity: 0 });
  });

  it("is a pure function, and keeps progress inside 0..1", () => {
    expect(at("bidding", 0.42, 3)).toEqual(at("bidding", 0.42, 3));
    expect(at("arriving", 7)).toEqual(at("arriving", 1));
    expect(at("leaving", Number.NaN)).toEqual(at("leaving", 0));
    expect(motionFor("idle", 0, Number.POSITIVE_INFINITY, 0.5).turn).toBe(motionFor("idle", 0, 0, 0.5).turn);
    expect(REST.opacity).toBe(1);
  });

  it("eases smoothly and gives each mind its own steady seed", () => {
    expect(smooth(0, 1, -1)).toBe(0);
    expect(smooth(0, 1, 0.5)).toBe(0.5);
    expect(smooth(0, 1, 2)).toBe(1);
    expect(seedOf("m12")).toBe(seedOf("m12"));
    expect(seedOf("m12")).not.toBe(seedOf("m13"));
    expect(seedOf("m12")).toBeGreaterThanOrEqual(0);
    expect(seedOf("m12")).toBeLessThan(1);
  });
});

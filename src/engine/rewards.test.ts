import { describe, expect, it } from "vitest";
import { engineConfig } from "./config";
import { hbar } from "./money";
import { pathRewards, rewardSignal } from "./rewards";
import { HOUSE } from "./types";

const config = engineConfig();
const sum = (deltas: Readonly<Record<string, number>>): number => Object.values(deltas).reduce((a, b) => a + b, 0);

describe("reward signal", () => {
  it("is centred: 2s − 1", () => {
    expect(rewardSignal(9_800, config)).toBe(hbar(0.96));
    expect(rewardSignal(5_000, config)).toBe(0);
    expect(rewardSignal(0, config)).toBe(-hbar(1));
    expect(rewardSignal(10_000, config)).toBe(hbar(1));
  });

  it("can be left uncentred and scaled", () => {
    const raw = engineConfig({ centerReward: false, rewardScaleBp: 20_000 });
    expect(rewardSignal(7_500, raw)).toBe(hbar(1.5));
  });

  it("rejects a score outside 0–10,000 basis points", () => {
    expect(() => rewardSignal(10_001, config)).toThrow(RangeError);
    expect(() => rewardSignal(0.5, config)).toThrow(RangeError);
  });
});

describe("path rewards (the spec's worked job)", () => {
  it("splits 0.96 over three actions and adds a 0.48 bonus for the final answer", () => {
    const outcome = pathRewards({ path: ["m01", "m02", "m03"], finalAuthor: "m03", scoreBp: 9_800, config });
    expect(outcome.signal).toBe(hbar(0.96));
    expect(outcome.perShare).toBe(hbar(0.32));
    expect(outcome.bonus).toBe(hbar(0.48));
    expect(outcome.deltas).toEqual({
      m01: hbar(0.32),
      m02: hbar(0.32),
      m03: hbar(0.8),
      [HOUSE]: -hbar(1.44),
    });
  });

  it("charges every action on a failed job, and the final author half as much again", () => {
    const outcome = pathRewards({ path: ["m01", "m02", "m03"], finalAuthor: "m03", scoreBp: 0, config });
    expect(outcome.perShare).toBe(-33_333_333);
    expect(outcome.bonus).toBe(-hbar(0.5));
    expect(outcome.deltas.m03).toBe(-83_333_333);
    expect(sum(outcome.deltas)).toBe(0);
    expect(outcome.deltas[HOUSE]).toBe(149_999_999);
  });

  it("pays a mind once per action it took", () => {
    const outcome = pathRewards({ path: ["m01", "m01", "m02", "m03"], finalAuthor: "m03", scoreBp: 10_000, config });
    expect(outcome.deltas.m01).toBe(hbar(0.5));
    expect(outcome.deltas.m02).toBe(hbar(0.25));
    expect(outcome.deltas.m03).toBe(hbar(0.75));
  });

  it("can pay each mind once instead", () => {
    const unique = engineConfig({ perUniqueAuthor: true });
    const outcome = pathRewards({ path: ["m01", "m01", "m02"], finalAuthor: null, scoreBp: 10_000, config: unique });
    expect(outcome.deltas).toEqual({ m01: hbar(0.5), m02: hbar(0.5), [HOUSE]: -hbar(1) });
  });

  it("pays no bonus when nobody submitted a final answer", () => {
    const outcome = pathRewards({ path: ["m01", "m02"], finalAuthor: null, scoreBp: 0, config });
    expect(outcome.bonus).toBe(0);
    expect(outcome.deltas).toEqual({ m01: -hbar(0.5), m02: -hbar(0.5), [HOUSE]: hbar(1) });
  });

  it("moves no money when nobody acted", () => {
    const outcome = pathRewards({ path: [], finalAuthor: null, scoreBp: 0, config });
    expect(outcome.deltas).toEqual({ [HOUSE]: 0 });
  });

  it("can pay the whole signal to the final actor (Algorithm 1 as printed)", () => {
    const finalOnly = engineConfig({ rewardTarget: "final_actor" });
    const outcome = pathRewards({ path: ["m01", "m02", "m03"], finalAuthor: "m03", scoreBp: 9_800, config: finalOnly });
    expect(outcome.deltas).toEqual({ m03: hbar(0.96), [HOUSE]: -hbar(0.96) });
  });
});

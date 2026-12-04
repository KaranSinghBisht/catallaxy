import { describe, expect, it } from "vitest";
import { byFamily, paired, perJob, trainingBlocks, type Pass, type TrainingJob } from "./results-stats";

const pass = (repeat: number, scores: Record<string, [string, number]>): Pass => ({
  repeat,
  scores: Object.entries(scores).map(([id, [family, scoreBp]]) => ({ id, family, scoreBp })),
});

describe("a run's results", () => {
  const gen0 = [pass(1, { h01: ["A", 0], h02: ["A", 10_000], h03: ["E", 0] }), pass(2, { h01: ["A", 6_000], h02: ["A", 10_000], h03: ["E", 0] })];
  const final = [pass(1, { h01: ["A", 10_000], h02: ["A", 10_000], h03: ["E", 5_000] }), pass(2, { h01: ["A", 8_000], h02: ["A", 10_000], h03: ["E", 0] })];

  it("averages each job over its passes, then each family over its jobs", () => {
    const jobs = perJob(gen0);
    expect(jobs.get("h01")).toEqual({ family: "A", score: 0.3 });
    const families = byFamily(jobs);
    expect(families.get("A")).toEqual({ jobs: 2, mean: 0.65 });
    expect(families.get("E")).toEqual({ jobs: 1, mean: 0 });
    expect(families.get("all")?.mean).toBeCloseTo(1.3 / 3, 10);
    expect([...families.keys()]).toEqual(["A", "E", "all"]);
  });

  it("compares two evaluations job by job, with the jobs better, worse and the same", () => {
    const result = paired(perJob(gen0), perJob(final), 2_000, 3);
    expect(result).toMatchObject({ jobs: 3, better: 2, worse: 0, same: 1 });
    expect(result.meanDiff).toBeCloseTo((0.6 + 0 + 0.25) / 3, 10);
    expect(result.low).toBeGreaterThanOrEqual(0);
    expect(result.high).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(result.low).toBeLessThanOrEqual(result.meanDiff);
    expect(result.high).toBeGreaterThanOrEqual(result.meanDiff);
    expect(paired(perJob(gen0), perJob(final), 2_000, 3)).toEqual(result);
  });

  it("compares only the jobs both evaluations played", () => {
    const fewer = [pass(1, { h01: ["A", 10_000] })];
    expect(paired(perJob(gen0), perJob(fewer)).jobs).toBe(1);
    expect(paired(perJob(gen0), perJob([])).jobs).toBe(0);
    expect(Number.isNaN(paired(perJob(gen0), perJob([])).meanDiff)).toBe(true);
  });

  it("cuts training into blocks in the order played, with the jobs that stood apart from the void ones", () => {
    const job = (number: number, scoreBp: number, isVoid: boolean): TrainingJob => ({ number, id: `t${number}`, family: "A", scoreBp, void: isVoid, deaths: isVoid ? 1 : 0, births: 1 });
    const blocks = trainingBlocks([job(3, 10_000, false), job(1, 0, true), job(2, 6_000, false)], 2);
    expect(blocks).toEqual([
      { first: 1, last: 2, mean: 0.3, meanStanding: 0.6, voids: 1, deaths: 1, births: 2 },
      { first: 3, last: 3, mean: 1, meanStanding: 1, voids: 0, deaths: 0, births: 1 },
    ]);
    expect(() => trainingBlocks([], 0)).toThrow("a block holds a whole number of jobs");
  });
});

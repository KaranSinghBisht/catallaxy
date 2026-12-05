import { beforeAll, describe, expect, it } from "vitest";
import type { RunData } from "../../data/loadRun";
import { compileTimeline, FIRST_TERMINAL_STEP, FOUNDER_WEALTH } from "./compile";
import { jobCoins } from "./flows";
import { loadPublished } from "./testing";
import type { MindId, Timeline } from "./types";

let run: RunData;
let timeline: Timeline;

beforeAll(async () => {
  run = await loadPublished("run-2");
  timeline = compileTimeline(run);
});

describe("compileTimeline on run-2", () => {
  it("has every job and every mind", () => {
    expect(run.problems).toEqual([]);
    expect(timeline.jobs).toHaveLength(run.jobs.length);
    expect(timeline.minds).toHaveLength(run.state.minds.length + run.state.dead.length);
    expect(timeline.minds.filter((mind) => mind.bornAfterJob === null)).toHaveLength(12);
  });

  it("names each mind under the run's ENS parent and shows the survivors' ERC-8004 ids", () => {
    const m100 = timeline.minds.find((mind) => mind.id === "m100");
    expect(m100?.ensName).toBe("m100.run-2.catallaxy.eth");
    expect(timeline.minds.filter((mind) => mind.agentId !== null)).toHaveLength(19);
    expect(timeline.minds.every((mind) => mind.account !== null)).toBe(true);
  });

  it("dates each birth and death to its job", () => {
    timeline.jobs.forEach((job, index) => {
      for (const birth of job.births) expect(timeline.minds.find((mind) => mind.id === birth.mind)?.bornAfterJob).toBe(index);
      for (const death of job.deaths) expect(timeline.minds.find((mind) => mind.id === death.mind)?.diedInJob).toBe(index);
    });
  });

  it("never seats two minds at one desk at the same time", () => {
    const byId = new Map(timeline.minds.map((mind) => [mind.id, mind]));
    timeline.jobs.forEach((job, index) => {
      const previous = timeline.jobs[index - 1];
      const alive = previous === undefined ? Object.keys(timeline.startingWealth) : Object.keys(previous.wealthAfter);
      const seats = [...alive, ...job.births.map((birth) => birth.mind)].map((id) => `${byId.get(id)?.pit}:${byId.get(id)?.desk}`);
      expect(new Set(seats).size, `job ${index}`).toBe(seats.length);
    });
    for (const mind of timeline.minds) expect(mind.desk).toBeLessThan(timeline.desks[mind.pit]);
  });

  it("plays the jobs back to back, each part after the one before", () => {
    let at = 0;
    for (const job of timeline.jobs) {
      expect(job.phases.brief).toBe(at);
      const marks = [job.phases.brief, ...job.steps.flatMap((step) => [step.phases.wake, step.phases.bid, step.phases.act, step.phases.end]), job.phases.score, job.phases.settle, job.phases.rent, job.phases.lifecycle, job.phases.end];
      for (let i = 1; i < marks.length; i += 1) expect(marks[i]).toBeGreaterThanOrEqual(marks[i - 1] ?? 0);
      at = job.phases.end;
    }
    expect(timeline.duration).toBe(at);
  });

  it("asks everyone alive except on the closing step, where reporters bid unasked", () => {
    const job = timeline.jobs[1];
    const alive = Object.keys(timeline.jobs[0]?.wealthAfter ?? {});
    for (const step of job?.steps ?? []) {
      if (step.step >= FIRST_TERMINAL_STEP) expect(step.asked).toEqual([]);
      else expect([...step.asked].sort()).toEqual([...alive].sort());
      for (const mind of step.awake) if (step.step < FIRST_TERMINAL_STEP) expect(step.asked).toContain(mind);
    }
  });

  it("starts each founder with 0.5 HBAR", () => {
    expect(Object.values(timeline.startingWealth)).toEqual(Array(12).fill(FOUNDER_WEALTH));
  });

  it("moves exactly the money the records settle, job by job, void jobs included", () => {
    timeline.jobs.forEach((job, index) => {
      const before = index === 0 ? timeline.startingWealth : (timeline.jobs[index - 1]?.wealthAfter ?? {});
      const wealth = new Map<MindId, number>(Object.entries(before));
      for (const coin of jobCoins(job)) for (const { mind, amount } of coin.lands) wealth.set(mind, (wealth.get(mind) ?? 0) + amount);
      for (const [mind, amount] of Object.entries(job.wealthAfter)) expect(wealth.get(mind), `${job.id} ${mind}`).toBe(amount);
    });
    expect(timeline.jobs.some((job) => job.void)).toBe(true);
  });

  it("links each settled share to its transaction on HashScan", () => {
    const settled = timeline.jobs.find((job) => !job.void && job.payouts.length > 0);
    const coins = jobCoins(settled ?? timeline.jobs[0]!).filter((coin) => coin.id.includes(":reward:"));
    expect(coins.length).toBeGreaterThan(0);
    for (const coin of coins) expect(coin.transaction).toMatch(/^0\.0\.\d+@\d+\.\d+$/);
  });

  it("summarizes every action and finds the memo of each answered job", () => {
    for (const job of timeline.jobs) {
      for (const step of job.steps) expect(step.evidence?.summary.length ?? 1).toBeGreaterThan(0);
      if (job.endReason === "final_answer") expect(job.memo?.decision, job.id).toBeTruthy();
    }
  });
});

describe("compileTimeline on the other published runs", () => {
  it.each(["run-1", "run-3", "sample-3"])("compiles %s and conserves its money", async (name) => {
    const other = compileTimeline(await loadPublished(name));
    expect(other.jobs.length).toBeGreaterThan(0);
    other.jobs.forEach((job, index) => {
      const before = index === 0 ? other.startingWealth : (other.jobs[index - 1]?.wealthAfter ?? {});
      const wealth = new Map<MindId, number>(Object.entries(before));
      for (const coin of jobCoins(job)) for (const { mind, amount } of coin.lands) wealth.set(mind, (wealth.get(mind) ?? 0) + amount);
      for (const [mind, amount] of Object.entries(job.wealthAfter)) expect(wealth.get(mind), `${name} ${job.id} ${mind}`).toBe(amount);
    });
  });
});

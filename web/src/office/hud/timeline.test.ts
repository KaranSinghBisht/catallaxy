import { beforeAll, describe, expect, it } from "vitest";
import { compileTimeline } from "../timeline/compile";
import { stateAt } from "../timeline/stateAt";
import { loadPublished } from "../timeline/testing";
import type { Timeline } from "../timeline/types";
import { buildFeed, FEED_CAP, jobEntries, stepLine, thoughtOrder } from "./feed";
import { trackMarks } from "./marks";
import { memoProgress, momentAt, momentKey, momentRank, phaseRank } from "./moment";
import { raceOf, wealthAt } from "./race";
import { childrenOf, headlineStats, mindActions } from "./stats";

let run2: Timeline;
let run3: Timeline;
let pilot: Timeline;

const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));

beforeAll(async () => {
  [run2, run3, pilot] = await Promise.all([load("run-2"), load("run-3"), load("pilot-4")]);
});

describe("moments", () => {
  it("agree with the floor: the board is the same everywhere inside one moment (run-2, every 0.2 s of 8 jobs)", () => {
    const seen = new Map<string, string>();
    const end = run2.jobs[7]!.phases.end;
    for (let t = 0; t < end; t += 0.2) {
      const key = momentKey(momentAt(run2, t));
      const board = JSON.stringify(stateAt(run2, t).board);
      if (!seen.has(key)) seen.set(key, board);
      expect(board, `board changed inside ${key} at ${t.toFixed(1)} s`).toBe(seen.get(key));
    }
    expect(seen.size).toBeGreaterThan(40);
  });

  it("rank in the order a job plays", () => {
    expect(phaseRank(0, "wake")).toBeLessThan(phaseRank(0, "bid"));
    expect(phaseRank(0, "bid")).toBeLessThan(phaseRank(0, "bid", 1));
    expect(phaseRank(0, "act")).toBeLessThan(phaseRank(1, "wake"));
    expect(phaseRank(7, "act", 1)).toBeLessThan(phaseRank(null, "score"));
    expect(phaseRank(null, "settle")).toBeLessThan(phaseRank(null, "lifecycle"));
  });

  it("type the memo only while its reporter acts", () => {
    const job = run3.jobs.find((candidate) => candidate.memo !== null)!;
    const last = job.steps.find((step) => step.final)!;
    expect(memoProgress(job, last.phases.act - 0.1)).toBe(0);
    expect(memoProgress(job, last.phases.act + 0.5)).toBeGreaterThan(0);
    expect(memoProgress(job, last.phases.end)).toBe(1);
  });
});

describe("the mind feed", () => {
  it("shows every asked mind's thought in pilot-4, marked with its answer, the yes-sayers last", () => {
    const step = pilot.jobs[1]!.steps[0]!;
    const order = thoughtOrder(step);
    expect(order).toHaveLength(step.asked.length);
    for (const thought of order) expect(thought.said).toBe(step.awake.includes(thought.mind) ? "yes" : "no");
    const firstYes = order.findIndex((thought) => thought.said === "yes");
    expect(order.slice(firstYes).every((thought) => thought.said === "yes")).toBe(true);
    const entries = jobEntries(pilot.jobs[1]!).map((ranked) => ranked.entry);
    const thoughts = entries.filter((entry) => entry.kind === "thought");
    expect(thoughts.length).toBe(pilot.jobs[1]!.steps.reduce((sum, s) => sum + Object.keys(s.thoughts).length, 0));
    expect(
      thoughts.every(
        (entry) =>
          entry.text.length > 0 && entry.text === pilot.jobs[1]!.steps.find((s) => s.thoughts[entry.mind ?? ""] === entry.text)?.thoughts[entry.mind ?? ""],
      ),
    ).toBe(true);
  });

  it("still reads step by step in a run without thoughts", () => {
    const job = run3.jobs[36]!;
    const entries = jobEntries(job).map((ranked) => ranked.entry);
    expect(entries.some((entry) => entry.kind === "thought")).toBe(false);
    expect(entries.filter((entry) => entry.kind === "step").map((entry) => entry.text)).toEqual(job.steps.map(stepLine));
    expect(stepLine(job.steps[0]!)).toMatch(/^Step 1 · \d+ asked · \d+ want it$/);
  });

  it("does not give away the memo's decision before it is typed", () => {
    const job = run3.jobs[36]!;
    const index = job.steps.findIndex((step) => step.final);
    const acting = buildFeed(run3.jobs, { jobIndex: job.index, stepIndex: index, phase: "act", beat: 1 });
    expect(acting.some((entry) => entry.text.startsWith("files the memo"))).toBe(false);
    const scored = buildFeed(run3.jobs, { jobIndex: job.index, stepIndex: null, phase: "score", beat: 0 });
    expect(scored.some((entry) => entry.text === `files the memo: ${job.memo?.decision ?? ""}`)).toBe(true);
  });

  it("keeps the newest entries, oldest first, up to the moment", () => {
    const moment = momentAt(run3, run3.jobs[20]!.steps[0]!.phases.bid + 0.1);
    const feed = buildFeed(run3.jobs, moment);
    expect(feed.length).toBe(FEED_CAP);
    const current = jobEntries(run3.jobs[20]!).filter((ranked) => ranked.rank <= momentRank(moment));
    expect(feed.slice(-current.length).map((entry) => entry.key)).toEqual(current.map((ranked) => ranked.entry.key));
  });
});

describe("the wealth race and figures", () => {
  it("starts children from their parent's line and ends the bankrupt at zero", () => {
    const race = raceOf(run3);
    const child = race.series.find((line) => line.branchFrom !== null)!;
    const born = run3.minds.find((mind) => mind.id === child.mind)!.bornAfterJob!;
    // The line leaves the parent's line one job before the birth and reaches the child's own wealth after it.
    expect(child.points[0]).toEqual({ x: born, y: wealthAt(run3, child.branchFrom!, born) });
    expect(child.points[1]).toEqual({ x: born + 1, y: wealthAt(run3, child.mind, born + 1) });
    const dead = race.series.find((line) => line.diedAt !== null)!;
    expect(dead.points.at(-1)?.y).toBe(0);
    expect(race.series).toHaveLength(run3.minds.length);
  });

  it("counts minds, bankruptcies, jobs and HBAR paid out", () => {
    const stats = headlineStats(run3);
    expect(stats.jobs).toBe(63);
    expect(stats.minds).toBe(run3.minds.length);
    expect(stats.bankruptcies).toBe(run3.minds.filter((mind) => mind.diedInJob !== null).length);
    expect(stats.paidOut).toBeGreaterThan(0);
  });

  it("lists a mind's actions and children", () => {
    const winner = run3.jobs[36]!.steps[0]!.winner;
    expect(mindActions(run3, winner).some((action) => action.jobId === "t37" && action.step === 1)).toBe(true);
    const parent = run3.minds.find((mind) => mind.parent !== null)!.parent!;
    expect(childrenOf(run3, parent).length).toBeGreaterThan(0);
  });

  it("marks every job, bankruptcy and birth on the scrubber within the run", () => {
    const marks = trackMarks(run3);
    expect(marks.jobs).toHaveLength(63);
    expect(marks.jobs.every((job) => job.start >= 0 && job.end <= 1 && job.start < job.end)).toBe(true);
    expect(marks.deaths.reduce((sum, mark) => sum + mark.minds.length, 0)).toBe(run3.jobs.reduce((sum, job) => sum + job.deaths.length, 0));
  });
});

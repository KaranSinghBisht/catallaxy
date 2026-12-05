import { beforeEach, describe, expect, it } from "vitest";
import { useOffice } from "./store";
import type { JobPhases, JobTimeline, Timeline } from "./timeline/types";

const phases = (start: number): JobPhases => ({
  brief: start, score: start + 5, settle: start + 6, rent: start + 7, lifecycle: start + 8, end: start + 10,
});

const job = (index: number, start: number): JobTimeline => ({
  index, id: `t${index + 1}`, family: "A", brief: "", steps: [], memo: null, scoreBp: 0, void: false,
  endReason: "final_answer", checkerNotes: [], payouts: [], rent: [], deaths: [], births: [], transactions: [],
  wealthAfter: {}, phases: phases(start),
});

const timeline: Timeline = {
  run: "test", network: "testnet", minds: [], jobs: [job(0, 0), job(1, 10)], startingWealth: {},
  desks: { research: 0, execution: 0, math: 0, memo: 0 }, duration: 20,
};

describe("the office clock", () => {
  beforeEach(() => useOffice.setState({ timeline: null, t: 0, playing: false, speed: 1, selected: null, mode: "replay" }));

  it("moves only while playing, at its speed, and stops at the end", () => {
    const office = useOffice.getState();
    office.load(timeline);
    office.advance(1);
    expect(useOffice.getState().t).toBe(0);
    office.play();
    office.setSpeed(4);
    office.advance(2);
    expect(useOffice.getState().t).toBe(8);
    office.advance(10);
    expect(useOffice.getState()).toMatchObject({ t: 20, playing: false });
  });

  it("starts over when played from the end, and keeps seeks inside the run", () => {
    const office = useOffice.getState();
    office.load(timeline);
    office.seek(99);
    expect(useOffice.getState().t).toBe(20);
    office.play();
    expect(useOffice.getState()).toMatchObject({ t: 0, playing: true });
    office.seek(-3);
    expect(useOffice.getState().t).toBe(0);
  });

  it("jumps to a job's brief, and ignores a job that does not exist", () => {
    const office = useOffice.getState();
    office.load(timeline);
    office.jumpToJob(1);
    expect(useOffice.getState().t).toBe(10);
    office.jumpToJob(7);
    expect(useOffice.getState().t).toBe(10);
  });

  it("cannot play without a timeline", () => {
    useOffice.getState().play();
    expect(useOffice.getState().playing).toBe(false);
  });
});

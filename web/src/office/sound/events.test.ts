import { beforeAll, describe, expect, it } from "vitest";
import { compileTimeline } from "../timeline/compile";
import { GAVEL } from "../timeline/poses";
import { stateAt } from "../timeline/stateAt";
import { loadPublished } from "../timeline/testing";
import type { Timeline } from "../timeline/types";
import { eventsBetween } from "./events";

let timeline: Timeline;

beforeAll(async () => {
  timeline = compileTimeline(await loadPublished("run-2"));
});

describe("eventsBetween", () => {
  it("knocks the gavel when the floor shows the winner", () => {
    const step = timeline.jobs[1]!.steps[0]!;
    const gavel = step.phases.bid + (step.phases.act - step.phases.bid) * GAVEL;
    expect(eventsBetween(timeline, gavel - 0.01, gavel)).toContainEqual({ kind: "gavel", at: gavel });
    expect(stateAt(timeline, gavel - 0.001).board.winner).toBeNull();
    expect(stateAt(timeline, gavel + 0.001).board.winner).toBe(step.winner);
  });

  it("sounds every coin once, when it lands, across a whole job", () => {
    const job = timeline.jobs.find((j) => !j.void && j.payouts.length > 0)!;
    const events = eventsBetween(timeline, job.phases.brief, job.phases.end);
    expect(events.filter((event) => event.kind === "gavel")).toHaveLength(job.steps.length);
    expect(events.filter((event) => event.kind === "score")).toEqual([{ kind: "score", at: job.phases.score, paid: job.scoreBp >= 5_000, void: false }]);
    const split = (job.phases.brief + job.phases.end) / 2;
    const halves = [...eventsBetween(timeline, job.phases.brief, split), ...eventsBetween(timeline, split, job.phases.end)];
    expect(halves).toEqual(events);
  });

  it("marks each bankruptcy and birth", () => {
    const job = timeline.jobs.find((j) => j.deaths.length > 0 && j.births.length > 0)!;
    const events = eventsBetween(timeline, job.phases.lifecycle - 0.01, job.phases.end);
    expect(events.filter((event) => event.kind === "bankrupt")).toHaveLength(job.deaths.length);
    expect(events.filter((event) => event.kind === "birth")).toHaveLength(job.births.length);
  });

  it("is silent for an empty or backward window, and in order across jobs", () => {
    expect(eventsBetween(timeline, 10, 10)).toEqual([]);
    expect(eventsBetween(timeline, 20, 10)).toEqual([]);
    const events = eventsBetween(timeline, 0, timeline.jobs[3]!.phases.end);
    expect(events.map((event) => event.at)).toEqual([...events.map((event) => event.at)].sort((a, b) => a - b));
  });
});

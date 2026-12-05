import { describe, expect, it } from "vitest";
import { compileTimeline } from "./compile";
import { pickHighlights } from "./highlights";
import { loadPublished } from "./testing";
import { nextStop, tourOf, tourSeconds } from "./tour";

describe("tourOf", () => {
  it("visits run-3's best job, then a bankruptcy, then the births, each a whole job", async () => {
    const timeline = compileTimeline(await loadPublished("run-3"));
    const stops = tourOf(timeline);
    const picks = pickHighlights(timeline);
    expect(stops.map((stop) => stop.kind)).toEqual(["showcase", "bankruptcy", "birth"]);
    expect(stops.map((stop) => stop.job)).toEqual([picks.showcase, picks.bankruptcy, picks.birth]);
    expect(new Set(stops.map((stop) => stop.job)).size).toBe(3);
    for (const stop of stops) {
      const job = timeline.jobs[stop.job]!;
      expect([stop.start, stop.end]).toEqual([job.phases.brief, job.phases.end]);
      expect(stop.line).toMatch(/\.$/);
    }
    expect(stops[0]).toMatchObject({ title: "A job done well", line: "4 minds, 4 steps, a real transaction on Hedera, scored 1.00." });
    expect(stops[1]?.line).toBe("m10 runs out of money during the job, so the job is void.");
    expect(tourSeconds(stops)).toBeGreaterThan(60);
    expect(tourSeconds(stops)).toBeLessThan(150);
  });

  it("chains the stops and ends after the last", async () => {
    const stops = tourOf(compileTimeline(await loadPublished("run-3")));
    expect(nextStop(stops, stops[0]!.job)).toBe(stops[1]);
    expect(nextStop(stops, stops[2]!.job)).toBeNull();
    expect(nextStop(stops, -1)).toBeNull();
  });

  it("leaves out what a run does not have", async () => {
    const stops = tourOf(compileTimeline(await loadPublished("pilot-4")));
    expect(stops.map((stop) => stop.kind)).toEqual(["showcase", "birth"]);
    expect(stops[1]).toMatchObject({ title: "2 births", line: "2 minds are born." });
  });
});

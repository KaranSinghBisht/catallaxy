import { describe, expect, it } from "vitest";
import { compileTimeline } from "./compile";
import { pickHighlights } from "./highlights";
import { loadPublished } from "./testing";

describe("pickHighlights", () => {
  it.each(["run-2", "run-3"])("picks a traded success, a bankruptcy and a birth in %s", async (name) => {
    const timeline = compileTimeline(await loadPublished(name));
    const { showcase, bankruptcy, birth } = pickHighlights(timeline);
    const shown = timeline.jobs[showcase ?? -1];
    expect(shown?.void).toBe(false);
    expect(shown?.scoreBp).toBeGreaterThanOrEqual(9_000);
    expect(shown?.steps.some((step) => step.evidence?.transaction != null)).toBe(true);
    expect(shown?.steps.length).toBeLessThanOrEqual(6);

    const broke = timeline.jobs[bankruptcy ?? -1];
    expect(broke?.void).toBe(true);
    expect(broke?.deaths.some((death) => death.cause === "job")).toBe(true);
    expect(timeline.jobs[birth ?? -1]?.births.length).toBeGreaterThan(0);
  });

  it("is the same every time", async () => {
    const timeline = compileTimeline(await loadPublished("run-2"));
    expect(pickHighlights(timeline)).toEqual(pickHighlights(compileTimeline(await loadPublished("run-2"))));
  });
});

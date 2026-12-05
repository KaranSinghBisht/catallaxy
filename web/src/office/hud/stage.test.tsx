import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { compileTimeline } from "../timeline/compile";
import { captionAt, type Caption } from "../timeline/narrate";
import { loadPublished } from "../timeline/testing";
import { tourOf } from "../timeline/tour";
import type { Timeline } from "../timeline/types";
import { CaptionBar } from "./CaptionBar";
import { captionNear, EMPTY_TRACK, nextTrack, settled, splitMinds } from "./captions";
import { halfMinutes } from "./format";
import { momentAt, momentKey } from "./moment";
import { TourCard } from "./TourCard";
import { moveOn, watching, watchStep, type Watch } from "./watch";

let run3: Timeline;
let pilot: Timeline;
const ignore = (): void => undefined;
const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));

beforeAll(async () => {
  [run3, pilot] = await Promise.all([load("run-3"), load("pilot-4")]);
});

const say = (text: string, tone: Caption["tone"] = "plain", minds: string[] = []): Caption => ({ phase: "act", text, tone, minds });

describe("captions", () => {
  it("change only when the moment does, so the bar can select by the moment's key (run-3, every 0.1 s of 12 jobs)", () => {
    const seen = new Map<string, string>();
    for (let t = 0; t < run3.jobs[11]!.phases.end; t += 0.1) {
      const key = momentKey(momentAt(run3, t));
      const near = captionNear(run3, t);
      const text = `${near.resting ? "resting: " : ""}${near.caption?.text ?? ""}`;
      if (!seen.has(key)) seen.set(key, text);
      expect(text, `caption changed inside ${key} at ${t.toFixed(1)} s`).toBe(seen.get(key));
    }
  });

  it("keep the sentence just played between jobs, even when the clock is moved there", () => {
    const job = run3.jobs[56]!;
    const last = captionAt(run3, job.phases.lifecycle + 0.5);
    expect(last?.text).toMatch(/are born\.$/);
    expect(captionAt(run3, job.phases.end - 0.05)).toBeNull();
    expect(captionNear(run3, job.phases.end - 0.05)).toEqual({ caption: last, resting: true });
  });

  it("keep the last sentence through a pause and fade the old one out under a new one", () => {
    const first = nextTrack(EMPTY_TRACK, say("Step 1: all 24 minds decide."));
    expect(first.current?.id).toBe(1);
    expect(nextTrack(first, null)).toBe(first);
    expect(nextTrack(first, say("Step 1: all 24 minds decide."))).toBe(first);
    const second = nextTrack(first, say("m76 wins step 1.", "plain", ["m76"]));
    expect(second.current?.caption.text).toBe("m76 wins step 1.");
    expect(second.leaving).toBe(first.current);
    expect(settled(second).leaving).toBeNull();
  });

  it("split around the minds they name, so each can be a button", () => {
    expect(splitMinds("m10 pays m100, who went before.", ["m10", "m100"])).toEqual([
      { text: "m10", mind: "m10" },
      { text: " pays ", mind: null },
      { text: "m100", mind: "m100" },
      { text: ", who went before.", mind: null },
    ]);
    expect(splitMinds("m76's swap tool failed.", ["m76"])[0]).toEqual({ text: "m76", mind: "m76" });
    expect(splitMinds("Rent is due.", [])).toEqual([{ text: "Rent is due.", mind: null }]);
  });

  it("draw the sentence with the tone as an edge, minds as buttons, and rest faded between jobs", () => {
    const job = run3.jobs[36]!;
    const caption = captionAt(run3, job.steps[0]!.phases.act - 0.05)!;
    expect(caption.minds.length).toBeGreaterThan(0);
    const html = renderToStaticMarkup(<CaptionBar caption={caption} resting={false} announce onSelect={ignore} />);
    expect(html).toContain(`class="hud-caption hud-caption--${caption.tone}"`);
    expect(html).toContain(`<button type="button" class="hud-caption__mind" aria-label="Show ${caption.minds[0]}">${caption.minds[0]}</button>`);
    expect(html).toContain('aria-live="polite"');
    expect(renderToStaticMarkup(<CaptionBar caption={null} resting announce={false} onSelect={ignore} />)).toBe("");
    const bad = renderToStaticMarkup(<CaptionBar caption={say("m10 ran out of money.", "bad", ["m10"])} resting announce={false} onSelect={ignore} />);
    expect(bad).toContain("hud-caption hud-caption--bad is-resting");
    expect(bad).toContain('aria-live="off"');
  });
});

describe("the tour", () => {
  /** Plays a watch the way the clock does: through each job in turn, jumping where the watch says. */
  function play(start: Watch, last: number): { visited: number[]; rest: number | null } {
    const visited = [start.jobs[0]!];
    let watch: Watch | null = start;
    let job = start.jobs[0]!;
    for (let guard = 0; watch !== null && guard < 100; guard += 1) {
      const atEnd = job === last;
      const step = watchStep(watch, atEnd ? job : job + 1, atEnd);
      if (step.kind === "end") return { visited, rest: step.job };
      if (step.kind === "next") {
        visited.push(step.job);
        job = step.job;
        watch = step.watch;
      }
    }
    return { visited, rest: null };
  }

  it("plays each stop of run-3 in order and rests on the last, at 1½ minutes", () => {
    const stops = tourOf(run3);
    expect(halfMinutes(stops.reduce((sum, stop) => sum + stop.end - stop.start, 0))).toBe("1½");
    const tour = watching(
      stops.map((stop) => stop.job),
      true,
    )!;
    expect(play(tour, run3.jobs.length - 1)).toEqual({ visited: [36, 4, 56], rest: 56 });
  });

  it("stays on a stop until its job ends, ends at the run's end, and skips ahead", () => {
    const tour = watching([36, 4, 56], true)!;
    expect(watchStep(tour, 36, false)).toEqual({ kind: "stay" });
    expect(watchStep(tour, 37, false)).toMatchObject({ kind: "next", job: 4 });
    expect(moveOn(tour)).toMatchObject({ kind: "next", job: 4, watch: { at: 1 } });
    expect(moveOn({ ...tour, at: 2 })).toEqual({ kind: "end", job: 56 });
    const lastJob = watching([62], false)!;
    expect(watchStep(lastJob, 62, false)).toEqual({ kind: "stay" });
    expect(watchStep(lastJob, 62, true)).toEqual({ kind: "end", job: 62 });
    expect(watching([], true)).toBeNull();
  });

  it("covers pilot-4 in two stops", () => {
    const stops = tourOf(pilot);
    expect(
      play(
        watching(
          stops.map((stop) => stop.job),
          true,
        )!,
        pilot.jobs.length - 1,
      ).visited,
    ).toHaveLength(2);
  });

  it("shows the stop, why it is worth watching, and Skip (End tour on the last)", () => {
    const [first, , last] = tourOf(run3);
    const html = renderToStaticMarkup(<TourCard tour={{ stop: first!, number: 1, count: 3 }} onSkip={ignore} />);
    expect(html).toContain("Tour 1 of 3");
    expect(html).toContain("A job done well");
    expect(html).toContain(first!.line);
    expect(html).toContain('aria-keyshortcuts="N"');
    expect(html).toContain("Skip");
    expect(renderToStaticMarkup(<TourCard tour={{ stop: last!, number: 3, count: 3 }} onSkip={ignore} />)).toContain("End tour");
  });

  it("rounds its length to the half minute", () => {
    expect(halfMinutes(86)).toBe("1½");
    expect(halfMinutes(10)).toBe("½");
    expect(halfMinutes(120)).toBe("2");
  });
});

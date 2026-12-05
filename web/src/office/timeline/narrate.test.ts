import { beforeAll, describe, expect, it } from "vitest";
import { formatHbar } from "../../lib/format";
import { compileTimeline } from "./compile";
import { indexTimeline } from "./index";
import { captionAt, listMinds } from "./narrate";
import { PACE } from "./pace";
import { loadPublished } from "./testing";
import type { JobTimeline, Timeline } from "./types";

let run3: Timeline;
let t37: JobTimeline;

beforeAll(async () => {
  run3 = compileTimeline(await loadPublished("run-3"));
  const found = run3.jobs.find((job) => job.id === "t37");
  if (found === undefined) throw new Error("run-3 has no job t37");
  t37 = found;
});

const text = (timeline: Timeline, t: number): string | undefined => captionAt(timeline, t)?.text;

describe("captionAt on run-3's job t37", () => {
  it("follows the job from the brief to the payment", () => {
    const [first, second] = t37.steps;
    if (first === undefined || second === undefined) throw new Error("t37 has fewer than two steps");
    expect(text(run3, t37.phases.brief + 0.1)).toBe("Job 37 of 63: the client posts a brief on the board.");
    expect(text(run3, first.phases.wake + 0.1)).toBe(`Step 1: all ${first.asked.length} minds decide whether the job needs their tool now.`);
    expect(text(run3, first.phases.bid + 0.1)).toBe("10 minds want step 1 and bid for it.");
    expect(text(run3, first.phases.act - 0.1)).toBe("m76 wins step 1 and pays its bid, 0.21 HBAR, to the house.");
    expect(text(run3, first.phases.act + 0.1)).toBe("m76 reads who can freeze, wipe or pause the token.");
    expect(text(run3, first.phases.act + PACE.act / 2 + 0.1)).toBe("m76 puts it on the board: DEMO: no freeze, wipe, pause or KYC key.");
    expect(captionAt(run3, second.phases.act - 0.1)).toMatchObject({ text: "m75 wins step 2 and pays its bid, 0.21 HBAR, to m76, who went before.", minds: ["m75", "m76"] });
    expect(text(run3, t37.steps.at(-1)!.phases.end - 0.1)).toBe("m80 files the memo: approve.");
    expect(captionAt(run3, t37.phases.score + 0.1)).toMatchObject({ text: "The checker scores the job 1.00. The client will pay the minds that worked on it.", tone: "good" });
    expect(captionAt(run3, t37.phases.settle + 0.1)).toMatchObject({ text: "The client pays 1.50 HBAR to the 4 minds that worked on the job.", tone: "good" });
  });

  it("says nothing in the breath between jobs", () => {
    expect(captionAt(run3, t37.phases.end - 0.1)).toBeNull();
  });

  it("gives the same sentence for the same instant", () => {
    const t = t37.steps[2]!.phases.act + 0.2;
    expect(captionAt(run3, t)).toEqual(captionAt(run3, t));
  });
});

describe("captionAt on the money and the lifecycle", () => {
  it("names the amount the coins carry at settlement", () => {
    const index = indexTimeline(run3);
    for (const job of run3.jobs.filter((j) => !j.void)) {
      let total = 0;
      for (const amount of index.jobs[job.index]!.rewards.values()) total += amount;
      const said = text(run3, job.phases.settle + 0.1) ?? "";
      if (total !== 0) expect(said, job.id).toContain(`${formatHbar(Math.abs(total))} HBAR`);
      expect(said.startsWith("The client pays"), job.id).toBe(total > 0);
    }
  });

  it("calls a job void when a mind went bankrupt in it, and hands the bids back", () => {
    const voided = run3.jobs.find((job) => job.void && job.deaths.some((death) => death.cause === "job"));
    if (voided === undefined) throw new Error("run-3 has no void job");
    const broke = voided.deaths.filter((death) => death.cause === "job").map((death) => death.mind);
    expect(captionAt(run3, voided.phases.score + 0.1)).toMatchObject({ tone: "bad", minds: broke });
    expect(text(run3, voided.phases.score + 0.1)).toContain("the job is void and every bid goes back");
    expect(text(run3, voided.phases.settle + 0.1)).toBe("Every bid paid in this job is handed back.");
  });

  it("names the bankrupt and the newborn", () => {
    const changing = run3.jobs.find((job) => job.deaths.length === 1 && job.births.length === 1 && job.births[0]?.parent != null);
    if (changing === undefined) throw new Error("run-3 has no job with one death and one birth");
    const said = captionAt(run3, changing.phases.lifecycle + 0.1);
    expect(said?.text).toBe(`${changing.deaths[0]!.mind} is bankrupt and leaves the floor. ${changing.births[0]!.mind} is born from ${changing.births[0]!.parent}.`);
    expect(said?.minds).toEqual([changing.deaths[0]!.mind, changing.births[0]!.mind]);
  });

  it("says the last step is for reporters only", () => {
    const long = run3.jobs.find((job) => job.steps.some((step) => step.asked.length === 0));
    if (long === undefined) return;
    const last = long.steps.find((step) => step.asked.length === 0)!;
    expect(text(run3, last.phases.wake + 0.1)).toBe(`Step ${last.step} is the last one allowed: only reporters may bid now, to file the memo.`);
  });
});

describe("captionAt on every published run", () => {
  it.each(["run-1", "run-2", "run-3", "pilot-4", "sample-3"])("has a short, whole sentence for every part of %s", async (name) => {
    const timeline = name === "run-3" ? run3 : compileTimeline(await loadPublished(name));
    const known = new Set(timeline.minds.map((mind) => mind.id));
    let captions = 0;
    for (let t = 0; t < timeline.duration; t += 0.25) {
      const said = captionAt(timeline, t);
      if (said === null) continue;
      captions += 1;
      expect(said.text.length, said.text).toBeLessThanOrEqual(160);
      expect(said.text, said.text).not.toMatch(/undefined|NaN|null| {2}/);
      expect(said.text, said.text).toMatch(/[.!?…]$/);
      for (const mind of said.minds) expect(known.has(mind), `${mind} in "${said.text}"`).toBe(true);
    }
    expect(captions).toBeGreaterThan(timeline.jobs.length * 4);
  });
});

describe("listMinds", () => {
  it("lists up to three and counts the rest", () => {
    expect(listMinds([])).toBe("");
    expect(listMinds(["m1"])).toBe("m1");
    expect(listMinds(["m1", "m2"])).toBe("m1 and m2");
    expect(listMinds(["m1", "m2", "m3"])).toBe("m1, m2 and m3");
    expect(listMinds(["m1", "m2", "m3", "m4", "m5"])).toBe("m1, m2, m3 and 2 more");
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { compileTimeline } from "./compile";
import { GAVEL } from "./poses";
import { stateAt } from "./stateAt";
import { loadPublished } from "./testing";
import type { JobTimeline, Timeline } from "./types";

let timeline: Timeline;

beforeAll(async () => {
  timeline = compileTimeline(await loadPublished("run-2"));
});

const job = (predicate: (job: JobTimeline) => boolean): JobTimeline => {
  const found = timeline.jobs.find(predicate);
  if (found === undefined) throw new Error("run-2 has no such job");
  return found;
};

describe("stateAt on run-2", () => {
  it("opens on the first brief with the founders at their desks", () => {
    const state = stateAt(timeline, 0);
    expect(state.board.phase).toBe("brief");
    expect(state.board.jobId).toBe(timeline.jobs[0]?.id);
    expect(state.minds).toHaveLength(12);
    for (const mind of state.minds) expect(mind).toMatchObject({ pose: "idle", wealth: timeline.startingWealth[mind.id], bubble: null });
    expect(state.shot).toEqual({ kind: "board" });
  });

  it("shows the asked thinking, then the awake bidding, then the gavel", () => {
    const step = job((j) => !j.void && j.steps.length > 1).steps[0]!;
    const thinking = stateAt(timeline, (step.phases.wake + step.phases.bid) / 2);
    expect(thinking.board.phase).toBe("wake");
    expect(thinking.minds.filter((mind) => mind.pose === "thinking").map((mind) => mind.id).sort()).toEqual([...step.asked].sort());

    const early = stateAt(timeline, step.phases.bid + 0.01);
    expect(early.board.winner).toBeNull();
    expect(early.minds.filter((mind) => mind.pose === "bidding").map((mind) => mind.id).sort()).toEqual([...step.awake].sort());

    const gavel = stateAt(timeline, step.phases.bid + (step.phases.act - step.phases.bid) * (GAVEL + 0.1));
    expect(gavel.board.winner).toBe(step.winner);
    expect(gavel.board.bids[0]?.mind).toBe(step.winner);
    expect(gavel.minds.find((mind) => mind.spotlight)?.id).toBe(step.winner);
    const amounts = gavel.board.bids.map((bid) => bid.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  });

  it("shows the winner's action and moves its bid to the one before", () => {
    const step = job((j) => j.steps.length > 1).steps[1]!;
    const acting = stateAt(timeline, step.phases.act + 0.5);
    const winner = acting.minds.find((mind) => mind.id === step.winner);
    expect(winner?.pose === "acting" || winner?.pose === "writing").toBe(true);
    expect(acting.shot).toEqual({ kind: "mind", mind: step.winner });
    if (step.winner !== step.paidTo && step.amount > 0) {
      expect(acting.coins).toContainEqual(expect.objectContaining({ from: step.winner, to: step.paidTo, amount: step.amount }));
    }
  });

  it("pays out from the client at settlement, and undoes the bids of a void job", () => {
    const settled = job((j) => !j.void && j.payouts.length > 0);
    const paying = stateAt(timeline, settled.phases.settle + 0.6);
    expect(paying.board.scoreBp).toBe(settled.scoreBp);
    expect(paying.coins.some((coin) => coin.from === "client" || coin.to === "client")).toBe(true);

    const voided = job((j) => j.void && j.steps.some((s) => s.amount > 0 && s.winner !== s.paidTo));
    const undoing = stateAt(timeline, voided.phases.settle + 0.5);
    expect(undoing.board.void).toBe(true);
    expect(undoing.coins.length).toBeGreaterThan(0);
    for (const coin of undoing.coins) expect(coin.id).toContain(":undo:");
  });

  it("walks the bankrupt out and the newborn in", () => {
    const changing = job((j) => j.deaths.length > 0 && j.births.length > 0);
    const during = stateAt(timeline, changing.phases.lifecycle + 0.4);
    const dead = changing.deaths[0]!.mind;
    const born = changing.births[0]!.mind;
    expect(during.minds.find((mind) => mind.id === dead)).toMatchObject({ pose: "leaving", bubble: { kind: "bankrupt" } });
    expect(during.minds.find((mind) => mind.id === born)?.pose).toBe("arriving");
    expect(during.shot).toEqual({ kind: "door" });

    const after = stateAt(timeline, changing.phases.end - 0.01);
    expect(after.minds.some((mind) => mind.id === dead)).toBe(false);
    expect(after.minds.find((mind) => mind.id === born)?.wealth).toBe(changing.wealthAfter[born]);
  });

  it("ends every job with the wealth the records give, and starts the next one from it", () => {
    timeline.jobs.forEach((current, index) => {
      const end = stateAt(timeline, current.phases.end - 1e-6);
      expect(end.minds.map((mind) => mind.id).sort(), current.id).toEqual(Object.keys(current.wealthAfter).sort());
      for (const mind of end.minds) expect(mind.wealth, `${current.id} ${mind.id}`).toBe(current.wealthAfter[mind.id]);
      const next = timeline.jobs[index + 1];
      if (next !== undefined) {
        const start = stateAt(timeline, next.phases.brief);
        for (const mind of start.minds) expect(mind.wealth).toBe(current.wealthAfter[mind.id]);
      }
    });
  });

  it("keeps one order of minds and holds the last instant past the end", () => {
    const ids = stateAt(timeline, 0).minds.map((mind) => mind.id);
    expect(ids).toEqual([...ids].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))));
    const past = stateAt(timeline, timeline.duration + 100);
    expect(past.board.jobIndex).toBe(timeline.jobs.length - 1);
    expect(past.board.phase).toBe("gap");
  });

  it("is fast enough to call every frame", () => {
    const started = performance.now();
    for (let i = 0; i < 20_000; i += 1) stateAt(timeline, (i / 20_000) * timeline.duration);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("stateAt on pilot-4, which recorded the minds' thoughts", () => {
  it("shows each asked mind's thought while it decides whether to wake", async () => {
    const pilot = compileTimeline(await loadPublished("pilot-4"));
    const step = pilot.jobs[1]!.steps[0]!;
    const state = stateAt(pilot, (step.phases.wake + step.phases.bid) / 2);
    const thinking = state.minds.filter((mind) => mind.pose === "thinking");
    expect(thinking.length).toBe(step.asked.length);
    for (const mind of thinking) expect(mind.bubble).toEqual({ kind: "thought", text: step.thoughts[mind.id] });
    expect(Object.values(step.thoughts).every((text) => text.length > 0 && text.length <= 200)).toBe(true);
  });
});

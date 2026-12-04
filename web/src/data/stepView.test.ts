import { describe, expect, it } from "vitest";
import { fixtureRun } from "../fixtures/economy";
import { bidders, fromMessage, fromRecord, highestBid } from "./stepView";

describe("step views", () => {
  it("orders bidders by bid, highest first, with ties by ID and mind without a bid last", () => {
    expect(bidders(["__proto__"], {})).toEqual([{ mind: "__proto__", bid: null }]);
    expect(bidders(["m09", "m02"], { m02: 12, m01: 12, m03: 20 })).toEqual([
      { mind: "m03", bid: 20 },
      { mind: "m01", bid: 12 },
      { mind: "m02", bid: 12 },
      { mind: "m09", bid: null },
    ]);
  });

  it("reads a step from a trace file and from a topic message alike", () => {
    const step = fixtureRun.jobs[0]?.record.steps[1];
    expect(step).toBeDefined();
    if (step === undefined) return;
    const fromFile = fromRecord(step);
    const fromTopic = fromMessage({ t: "step", run: "r", j: "t01", m: "train", s: step.step, b: step.bids, w: step.winner, p: step.paidTo, x: step.amount, h: step.actionHash, f: step.final });
    expect(fromTopic).toEqual(fromFile);
    expect(fromFile.winner).toBe("m04");
    expect(fromFile.paidTo).toBe("m01");
  });

  it("scales bars to the highest bid, never to zero", () => {
    expect(highestBid([])).toBe(1);
    const steps = (fixtureRun.jobs[0]?.record.steps ?? []).map(fromRecord);
    expect(highestBid(steps)).toBe(13_000_000);
  });
});

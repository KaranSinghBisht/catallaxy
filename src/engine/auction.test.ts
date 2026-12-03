import { describe, expect, it } from "vitest";
import { bidsFor, pickWinner, runAuction, withNewBids } from "./auction";
import { engineConfig } from "./config";
import { hbar } from "./money";
import { tieBreakKey } from "./rng";
import { testMind } from "./testing";

const config = engineConfig();

describe("auction (paper's rule: highest veteran bid + epsilon, fixed for life)", () => {
  it("gives a novice the highest eligible veteran bid plus epsilon, and it wins", () => {
    const eligible = [
      testMind(1, "depth", { bid: hbar(0.1) }),
      testMind(2, "powers", { bid: hbar(0.12) }),
      testMind(3, "holders"),
    ];
    const outcome = runAuction({ jobId: "job-1", step: 1, eligible, config });
    expect(outcome?.bids).toEqual({ m01: hbar(0.1), m02: hbar(0.12), m03: hbar(0.13) });
    expect(outcome?.newBids).toEqual({ m03: hbar(0.13) });
    expect(outcome?.winner).toBe("m03");
  });

  it("ignores veterans that are not eligible in this auction", () => {
    const eligible = [testMind(1, "depth", { bid: hbar(0.1) }), testMind(3, "holders")];
    expect(bidsFor(eligible, config).newBids).toEqual({ m03: hbar(0.11) });
  });

  it("gives a novice the base bid plus epsilon when no veteran is eligible", () => {
    const outcome = runAuction({ jobId: "job-1", step: 1, eligible: [testMind(1, "depth")], config });
    expect(outcome?.bids).toEqual({ m01: hbar(0.11) });
  });

  it("gives two novices in one auction the same bid (as in the released code)", () => {
    const eligible = [testMind(1, "depth", { bid: hbar(0.2) }), testMind(2, "powers"), testMind(3, "holders")];
    expect(bidsFor(eligible, config).newBids).toEqual({ m02: hbar(0.21), m03: hbar(0.21) });
  });

  it("never changes a bid once it is set", () => {
    const veteran = testMind(1, "depth", { bid: hbar(0.1) });
    const richer = testMind(2, "powers", { bid: hbar(0.3) });
    const { bids, newBids } = bidsFor([veteran, richer], config);
    expect(bids.m01).toBe(hbar(0.1));
    expect(newBids).toEqual({});
    expect(withNewBids([veteran, richer], newBids)).toEqual([veteran, richer]);
  });

  it("stores a novice's bid on the mind", () => {
    const minds = [testMind(1, "depth"), testMind(2, "powers", { bid: hbar(0.1) })];
    const stored = withNewBids(minds, { m01: hbar(0.11) });
    expect(stored[0]?.bid).toBe(hbar(0.11));
    expect(stored[1]).toBe(minds[1]);
  });

  it("breaks a tie by the hash of job, step and mind, the same way every time", () => {
    const bids = { m01: hbar(0.1), m02: hbar(0.1), m03: hbar(0.05) };
    const expected = tieBreakKey("job-7", 2, "m01") < tieBreakKey("job-7", 2, "m02") ? "m01" : "m02";
    expect(pickWinner("job-7", 2, bids)).toBe(expected);
    expect(pickWinner("job-7", 2, bids)).toBe(expected);
  });

  it("does not let the tie-break always favour the same mind", () => {
    const bids = { m01: hbar(0.1), m02: hbar(0.1) };
    const winners = new Set(Array.from({ length: 40 }, (_, step) => pickWinner("job-7", step, bids)));
    expect(winners.size).toBe(2);
  });

  it("returns null when nobody is eligible", () => {
    expect(runAuction({ jobId: "job-1", step: 1, eligible: [], config })).toBeNull();
  });
});

describe("auction in test mode", () => {
  it("uses existing bids, and zero for a mind that never earned one", () => {
    const eligible = [testMind(1, "depth", { bid: hbar(0.1) }), testMind(2, "powers")];
    const outcome = runAuction({ jobId: "held-out-1", step: 1, eligible, config, frozen: true });
    expect(outcome?.bids).toEqual({ m01: hbar(0.1), m02: 0 });
    expect(outcome?.newBids).toEqual({});
    expect(outcome?.winner).toBe("m01");
  });
});

describe("auction (alternative 'fixed' scheme)", () => {
  const fixed = engineConfig({ bidScheme: "fixed" });

  it("lets a novice bid base + epsilon once, then the base bid like everyone", () => {
    const eligible = [testMind(1, "depth", { bid: hbar(0.1) }), testMind(2, "powers")];
    const outcome = runAuction({ jobId: "job-1", step: 1, eligible, config: fixed });
    expect(outcome?.bids).toEqual({ m01: hbar(0.1), m02: hbar(0.11) });
    expect(outcome?.newBids).toEqual({ m02: hbar(0.1) });
    expect(outcome?.winner).toBe("m02");
  });
});

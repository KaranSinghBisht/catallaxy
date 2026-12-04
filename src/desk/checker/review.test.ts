import { describe, expect, it } from "vitest";
import { reviewTruth } from "../review";
import { evidenceItem, SAUCE } from "../testing";
import type { Memo } from "../types";
import { scoreReview, type ReviewCase } from "./review";
import type { TradeSummary } from "./trade";

/** Price down 40% and the pool's HBAR down 30%, against limits of 25% and 20%: exit, with two red flags. */
const truth = reviewTruth(
  { exitDropPct: 25, reduceDrainPct: 20, reduceImpactPct: null },
  1n,
  { hbar: 1_000_000_000_000n, token: 500_000_000n },
  { hbar: 700_000_000_000n, token: 583_333_333n },
);
const shown = [evidenceItem(1, "history", { token: SAUCE, price_drop_pct: 40, hbar_drain_pct: 30 })];
const memo = (decision: Memo["decision"], findings: Memo["findings"] = []): Memo => ({ decision, findings, venue: null, tokens_out: null, answer_units: null, allocation: null, text: "t" });
const review = (over: Partial<ReviewCase>): ReviewCase => ({ token: SAUCE, truth, memo: null, trade: null, evidence: shown, ...over });
const both: Memo["findings"] = [
  { code: "price_drop", evidence: [1] },
  { code: "liquidity_drain", evidence: [1] },
];

describe("scoring a review", () => {
  it("gives full marks for the right verdict, every red flag and the evidence that shows each", () => {
    const verdict = scoreReview(review({ memo: memo("exit", both) }));
    expect(verdict.scoreBp).toBe(10_000);
    expect(verdict.notes.at(-1)).toMatch(/^red flags: price_drop, liquidity_drain, so exit \(price fell 39\.99/);
  });

  it("takes off for a missed flag and for evidence from a tool that does not show it", () => {
    const fromDepth = [evidenceItem(1, "depth", { token: SAUCE })];
    // 0.6 for the verdict, half the findings (one of two), no citations.
    expect(scoreReview(review({ memo: memo("exit", [{ code: "price_drop", evidence: [1] }]), evidence: fromDepth })).scoreBp).toBe(7_000);
  });

  it("scores nothing for a wrong verdict, any trade or no memo, and names the right verdict only in the answer note", () => {
    expect(scoreReview(review({ memo: memo("reduce", both) }))).toEqual({ scoreBp: 0, notes: ["wrong decision", expect.stringMatching(/^red flags:/)] });
    expect(scoreReview(review({ memo: memo("exit", both), trade: {} as TradeSummary })).notes[0]).toBe("the desk traded in a review, which asks for a verdict only");
    expect(scoreReview(review({})).notes[0]).toBe("no memo was filed");
  });

  it("scores nothing when the token had no pool to judge", () => {
    expect(scoreReview(review({ truth: null, memo: memo("keep") }))).toEqual({ scoreBp: 0, notes: ["the token had no SaucerSwap V1 pool at the purchase or now"] });
  });
});

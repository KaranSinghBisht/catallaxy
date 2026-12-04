import { describe, expect, it } from "vitest";
import type { Evidence } from "../../engine/ports";
import { FakeFacts } from "../testing";
import { PLACE_TOKENS, placeJob, POOLS, USDC, YIELDS } from "../testing-place";
import type { Memo } from "../types";
import { candidatesFor, placeTruthFor, scorePlacement, type PlaceJob } from "./placement";

const facts = new FakeFacts(PLACE_TOKENS, YIELDS);
const job = placeJob({ noFreeze: true, maxPoolPct: 50 }) as PlaceJob;
const { sauceHbar, hbarDovu, usdcHbar } = POOLS;

const listing: Evidence = {
  n: 1,
  step: 1,
  mind: "m07",
  role: "yields",
  input: { sort_by: "apy" },
  output: JSON.stringify({ pools: Object.values(POOLS).map(({ pool, symbol }) => ({ pool, symbol })) }),
  ok: true,
  final: false,
};
const memo = (allocation: Memo["allocation"], decision: Memo["decision"] = "place"): Memo => ({
  decision,
  findings: [],
  venue: null,
  tokens_out: null,
  answer_units: null,
  allocation,
  text: "The plan.",
});
const best = [
  { pool: hbarDovu.pool, pct: 50, evidence: [1] },
  { pool: sauceHbar.pool, pct: 50, evidence: [1] },
];

describe("a placement's candidates", () => {
  it("are the listed pools with figures on the job's date, with the tokens that can be frozen", async () => {
    const candidates = await candidatesFor(job, facts);
    expect(candidates).toHaveLength(4);
    expect(candidates.find((candidate) => candidate.listing.pool === usdcHbar.pool)?.frozen).toEqual([USDC]);
    expect(candidates.find((candidate) => candidate.listing.pool === sauceHbar.pool)?.frozen).toEqual([]);
  });

  it("leave out a pool DeFiLlama had no figures for", async () => {
    const partial = new FakeFacts(PLACE_TOKENS, { [sauceHbar.pool]: YIELDS[sauceHbar.pool] ?? (undefined as never) });
    expect((await candidatesFor(job, partial)).map((candidate) => candidate.listing.symbol)).toEqual(["SAUCE-HBAR"]);
  });
});

describe("a placement's score", () => {
  it("is full for the best allowed plan, citing the yields for each pool", async () => {
    const truth = await placeTruthFor(job, facts);
    const verdict = scorePlacement({ truth, memo: memo(best), trade: null, evidence: [listing] });
    expect(verdict.scoreBp).toBe(10_000);
    expect(verdict.notes.at(-1)).toMatch(/^right answer: 50% HBAR-DOVU \(saucerswap-v1, 25280848…\), 50% SAUCE-HBAR \(saucerswap-v1, d88fe316…\), earning 10\.67% a year$/);
  });

  it("is the share of the best yield, with nothing for citations that do not show the pool", async () => {
    const truth = await placeTruthFor(job, facts);
    const half = [
      { pool: hbarDovu.pool, pct: 25, evidence: [1] },
      { pool: "cash", pct: 75, evidence: [] },
    ];
    // 25% of 15.23% is 3.8075%, 35.70% of the best 10.665%: 2,856 of 8,000.
    expect(scorePlacement({ truth, memo: memo(half), trade: null, evidence: [listing] }).scoreBp).toBe(2_856 + 2_000);
    expect(scorePlacement({ truth, memo: memo(half), trade: null, evidence: [] }).scoreBp).toBe(2_856);
  });

  it("ignores a pool listed at 0%, even one the brief rules out", async () => {
    const truth = await placeTruthFor(job, facts);
    const withZero = [...best, { pool: usdcHbar.pool, pct: 0, evidence: [] }];
    expect(scorePlacement({ truth, memo: memo(withZero), trade: null, evidence: [listing] }).scoreBp).toBe(10_000);
  });

  it("is nothing for a plan that breaks the brief, a missing plan, the wrong decision or a trade", async () => {
    const truth = await placeTruthFor(job, facts);
    const frozen = [
      { pool: usdcHbar.pool, pct: 50, evidence: [1] },
      { pool: hbarDovu.pool, pct: 50, evidence: [1] },
    ];
    const zero = (verdict: { scoreBp: number; notes: readonly string[] }) => [verdict.scoreBp, verdict.notes[0]];
    expect(zero(scorePlacement({ truth, memo: memo(frozen), trade: null, evidence: [listing] }))).toEqual([0, `the plan breaks the brief: USDC-HBAR (saucerswap-v1) holds ${USDC}, which can be frozen`]);
    expect(zero(scorePlacement({ truth, memo: memo(null), trade: null, evidence: [listing] }))).toEqual([0, "the memo gives no allocation"]);
    expect(zero(scorePlacement({ truth, memo: memo(best, "approve"), trade: null, evidence: [listing] }))).toEqual([0, "wrong decision: a placement's memo decides place"]);
    expect(zero(scorePlacement({ truth, memo: null, trade: null, evidence: [] }))).toEqual([0, "no memo was filed"]);
    const trade = { receipts: [], shown: [], hbarIn: 100_000_000n, tokensOut: 1n, bestOut: 1n };
    expect(zero(scorePlacement({ truth, memo: memo(best), trade, evidence: [listing] }))).toEqual([0, "the desk traded in a placement, which asks for a plan only"]);
  });
});

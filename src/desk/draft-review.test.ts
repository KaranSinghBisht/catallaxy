import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { draftJobs, type Candidate } from "./draft";
import { draftReview, historyKey, niceWhole, reviewBrief, spokenTime, type HistoryBook, type ReviewSource } from "./draft-review";
import { pctOf, priceDrop, reservesOf, reviewTruth, sellImpact, type Reserves } from "./review";
import type { TokenProfile } from "./scout";
import { deskJobSchema, type DeskJob } from "./types";

const SNAPSHOT = { block: 100, timestamp: "1796347156.183295012" };
const TIMES = ["2026-11-07T01:19:00Z", "2026-11-18T01:19:00Z", "2026-11-25T01:19:00Z", "2026-11-30T01:19:00Z"];

function token(index: number): TokenProfile {
  return { token: `0.0.${5_000 + index}`, symbol: `TKN${index}`, decimals: 6, keys: [], adminKey: false, maxFractionalFeeBp: 0, fixedFees: 0, pool: `0.0.${9_000 + index}`, poolHbar: 10_000, topHolderPct: 10, quoteV1: "5000000", quoteV2: null };
}

/** Today 10,000 HBAR against 5 million tokens. Before: price 1.7×, 1.2×, 1.05× and 1× today's; HBAR 1.5×, 1×, 1.05×, 1×. */
const NOW: Reserves = { hbar: 1_000_000_000_000n, token: 5_000_000_000_000n };
const PAST: readonly Reserves[] = [
  { hbar: 1_500_000_000_000n, token: 4_411_764_705_882n },
  { hbar: 1_000_000_000_000n, token: 4_166_666_666_667n },
  { hbar: 1_050_000_000_000n, token: 5_000_000_000_000n },
  NOW,
];
const asPool = (reserves: Reserves) => ({ pool: "0.0.9000", hbarTinybars: String(reserves.hbar), tokenUnits: String(reserves.token) });
const source: ReviewSource = {
  times: TIMES.map((since, index) => ({ since, at: { block: 90 + index, timestamp: "1795000000.000000000" } })),
  pools: { now: asPool(NOW), past: PAST.map(asPool) },
};
const candidates: Candidate[] = [1, 2, 3].map((index) => ({ network: "mainnet", snapshot: SNAPSHOT, profile: token(index) }));
const book: HistoryBook = new Map(candidates.map((candidate) => [historyKey("mainnet", candidate.profile.token, SNAPSHOT.block), source]));

/** The pool a job's position was bought from. */
function thenOf(job: DeskJob & { family: "D" }): Reserves {
  const index = TIMES.indexOf(job.position.since);
  const then = PAST[index];
  if (then === undefined) throw new Error(`no recorded moment ${job.position.since}`);
  return then;
}

describe("drafting a position review", () => {
  it("gives the verdict asked for, with every number well clear of its limit", () => {
    const drafted = { keep: 0, reduce: 0, exit: 0 };
    for (const target of ["keep", "reduce", "exit"] as const) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const review = draftReview(target, PAST[0] ?? NOW, NOW, 6, seededRng(seed));
        if (review === null) continue;
        drafted[target] += 1;
        const truth = reviewTruth(review.rule, review.units, PAST[0] ?? NOW, NOW);
        expect(truth.decision).toBe(target);
        const { exitDropPct, reduceDrainPct, reduceImpactPct } = review.rule;
        if (exitDropPct !== null) expect(Math.abs(truth.change.priceDropPct - exitDropPct)).toBeGreaterThanOrEqual(3);
        if (reduceDrainPct !== null) expect(Math.abs(truth.change.hbarDrainPct - reduceDrainPct)).toBeGreaterThanOrEqual(3);
        if (reduceImpactPct !== null) expect(Math.abs(truth.change.impactPct - reduceImpactPct)).toBeGreaterThanOrEqual(reduceImpactPct * 0.4);
      }
    }
    for (const count of Object.values(drafted)) expect(count).toBeGreaterThan(10);
  });

  it("cannot ask for an exit when the price has not fallen enough", () => {
    for (let seed = 1; seed <= 10; seed += 1) expect(draftReview("exit", NOW, NOW, 6, seededRng(seed))).toBeNull();
    expect(pctOf(priceDrop(PAST[3] ?? NOW, NOW))).toBe(0);
  });

  it("drafts reviews in turns of keep, reduce and exit, each at a recorded moment, never the same moment twice", () => {
    const jobs = draftJobs(candidates, { prefix: "h", count: 9, live: false, pattern: ["D"], histories: book }, seededRng(1));
    const reviews = jobs.flatMap((job) => (job.family === "D" ? [job] : []));
    expect(reviews).toHaveLength(9);
    const verdicts = reviews.map((job) => reviewTruth(job.rule, BigInt(job.position.units), thenOf(job), NOW).decision);
    expect(verdicts).toEqual(["keep", "reduce", "exit", "keep", "reduce", "exit", "keep", "reduce", "exit"]);
    for (const job of reviews) {
      expect(() => deskJobSchema.parse(job)).not.toThrow();
      expect(job.snapshot).toEqual(SNAPSHOT);
      expect(job.brief).toContain(job.token);
      expect(job.brief).toContain(spokenTime(job.position.since));
    }
    const moments = reviews.map((job) => `${job.token}:${job.position.since}`);
    expect(new Set(moments).size).toBe(moments.length);
  });

  it("needs a pool history: without one there is no review to draft", () => {
    expect(() => draftJobs(candidates, { prefix: "h", count: 1, live: false, pattern: ["D"] }, seededRng(1))).toThrow(/\(D, keep\); scout more tokens/);
    expect(reservesOf(source.pools.now)).toEqual(NOW);
  });
});

describe("a review brief", () => {
  it("states the position in whole tokens, the purchase time in words, and every limit", () => {
    const rule = { exitDropPct: 25, reduceDrainPct: 20, reduceImpactPct: 3 };
    const brief = reviewBrief(token(1), 500_000_000n, "2026-11-20T14:05:00Z", rule, seededRng(1));
    expect(brief).toContain("500 TKN1 (0.0.5001)");
    expect(brief).toContain("Nov 20, 2026 at 14:05 UTC");
    expect(brief).toMatch(/Exit if its price in HBAR on SaucerSwap V1 has fallen more than 25% since we bought\. Otherwise reduce if the V1 pool has lost more than 20% of its HBAR since then, or if selling the whole position in one V1 swap would get an average price more than 3% below what a tiny sale gets\. Otherwise keep\./);
    expect(reviewBrief(token(1), 2_000_000n, "2026-11-20T14:05:00Z", { exitDropPct: null, reduceDrainPct: 15, reduceImpactPct: null }, seededRng(2))).toMatch(/2 TKN1 .* Reduce if the V1 pool has lost more than 15% of its HBAR since then\. Otherwise keep\./);
    expect(brief.length).toBeLessThanOrEqual(600);
  });

  it("rounds a position to two significant digits of whole tokens", () => {
    expect(niceWhole(0.4)).toBeNull();
    expect(niceWhole(7.6)).toBe(8n);
    expect(niceWhole(1_234_567)).toBe(1_200_000n);
    expect(spokenTime("2026-01-05T09:00:00Z")).toBe("Jan 5, 2026 at 09:00 UTC");
    expect(pctOf(sellImpact(1_000_000n, NOW))).toBeLessThan(0.01);
  });
});

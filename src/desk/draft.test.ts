import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { capacityBrief, draftJobs, draftVetRule, LEADS, sellable, usable, venueGapBp, vetBrief, type Candidate, type DraftFamily } from "./draft";
import type { TokenProfile } from "./scout";
import { deskJobSchema, KEY_POWERS, type VetRule } from "./types";

const SNAPSHOT = { block: 100, timestamp: "1796347156.183295012" };
/** Layer 1's mix, which the tests of vetting and execution jobs were written for. */
const AAB: readonly DraftFamily[] = ["A", "A", "B"];
/** Layer 2's first mix, before position reviews, which need pool histories (draft-review.test.ts). */
const AABE: readonly DraftFamily[] = ["A", "A", "B", "E"];

function profile(index: number, overrides: Partial<TokenProfile> = {}): TokenProfile {
  return {
    token: `0.0.${5_000 + index}`,
    symbol: `TKN${index}`,
    decimals: 8,
    keys: [],
    adminKey: false,
    maxFractionalFeeBp: 0,
    fixedFees: 0,
    pool: `0.0.${9_000 + index}`,
    poolHbar: 1_200,
    topHolderPct: 22,
    quoteV1: "5000000",
    quoteV2: null,
    ...overrides,
  };
}

/** The answer straight from a profile, by the checker's rules. */
function broken(token: TokenProfile, rule: VetRule): string[] {
  const out: string[] = rule.forbidKeys.filter((power) => token.keys.includes(power)).map((power) => `${power}_key`);
  if (rule.maxFeeBp !== null && (token.fixedFees > 0 || token.maxFractionalFeeBp > rule.maxFeeBp)) out.push("custom_fee");
  if (rule.minPoolHbar !== null && token.poolHbar < rule.minPoolHbar) out.push("low_liquidity");
  if (rule.maxHolderPct !== null && token.topHolderPct > rule.maxHolderPct) out.push("holder_concentration");
  return out;
}

/** A varied population: keys, fees, pool sizes and holder shares all differ. */
function population(count: number): TokenProfile[] {
  const rng = seededRng(7);
  return Array.from({ length: count }, (_, index) =>
    profile(index, {
      keys: KEY_POWERS.filter(() => rng.next() < 0.25),
      maxFractionalFeeBp: rng.next() < 0.15 ? 400 : 0,
      fixedFees: rng.next() < 0.05 ? 1 : 0,
      poolHbar: Math.floor(60 + rng.next() ** 3 * 80_000),
      topHolderPct: Math.floor(rng.next() * 100),
      quoteV2: rng.next() < 0.3 ? "4900000" : null,
    }),
  );
}

describe("a drafted vetting rule", () => {
  it("gives the answer it was drafted for, clear of every threshold", () => {
    const rng = seededRng(3);
    let drafted = 0;
    for (const token of population(120)) {
      for (const target of ["approve", "reject"] as const) {
        const draft = draftVetRule(token, target, rng);
        if (draft === null) continue;
        drafted += 1;
        const { rule } = draft;
        expect(broken(token, rule).length > 0 ? "reject" : "approve").toBe(target);
        if (rule.minPoolHbar !== null) expect(Math.abs(token.poolHbar - rule.minPoolHbar) / token.poolHbar).toBeGreaterThanOrEqual(0.3 - 1e-9);
        if (rule.maxHolderPct !== null) expect(Math.abs(token.topHolderPct - rule.maxHolderPct)).toBeGreaterThanOrEqual(5);
        expect(draft.order.length).toBeGreaterThanOrEqual(2);
      }
    }
    expect(drafted).toBeGreaterThan(150);
  });

  it("never approves a token whose fee or KYC gate would spoil the buy", () => {
    const rng = seededRng(1);
    expect(draftVetRule(profile(1, { maxFractionalFeeBp: 400 }), "approve", rng)).toBeNull();
    expect(draftVetRule(profile(2, { keys: ["kyc"] }), "approve", rng)).toBeNull();
  });

  it("writes a brief that names the token and every threshold", () => {
    const rng = seededRng(5);
    const token = profile(1, { keys: ["wipe"], poolHbar: 300, topHolderPct: 80 });
    for (let i = 0; i < 40; i += 1) {
      const draft = draftVetRule(token, "reject", rng);
      if (draft === null) throw new Error("this token can always be rejected");
      const brief = vetBrief(token, 2, draft, rng);
      expect(brief).toContain("TKN1 (0.0.5001)");
      expect(brief).toContain("2 HBAR");
      if (draft.rule.minPoolHbar !== null) expect(brief).toContain(`${draft.rule.minPoolHbar.toLocaleString("en-US")} HBAR`);
      if (draft.rule.maxHolderPct !== null) expect(brief).toContain(`${draft.rule.maxHolderPct}%`);
      if (draft.rule.maxFeeBp !== null && draft.rule.maxFeeBp > 0) expect(brief).toContain(`${draft.rule.maxFeeBp / 100}%`);
      for (const power of draft.rule.forbidKeys) expect(brief.toLowerCase()).toMatch(power === "kyc" ? /kyc/ : new RegExp(power));
      expect(brief.length).toBeLessThanOrEqual(600);
    }
  });
});

describe("a drafted job set", () => {
  const candidates: Candidate[] = [
    ...population(60).map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token })),
    ...population(20).map((token) => ({ network: "mainnet" as const, snapshot: SNAPSHOT, profile: { ...token, token: `0.0.${Number(token.token.slice(4)) + 70_000}` } })),
  ];

  it("is valid, mixes the families in every block and balances the answers", () => {
    const jobs = draftJobs(candidates, { prefix: "t", count: 30, live: true, pattern: AAB }, seededRng(1));
    expect(jobs.map((job) => job.id)).toEqual(Array.from({ length: 30 }, (_, index) => `t${String(index + 1).padStart(2, "0")}`));
    for (const job of jobs) expect(() => deskJobSchema.parse(job)).not.toThrow();
    for (let block = 0; block < 10; block += 1) {
      expect(jobs.slice(block * 3, block * 3 + 3).map((job) => job.family).sort()).toEqual(["A", "A", "B"]);
    }
    const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
    const answers = jobs.flatMap((job) => (job.family === "A" ? [broken(byToken.get(job.token) as TokenProfile, job.rule).length > 0 ? "reject" : "approve"] : []));
    expect(answers.filter((answer) => answer === "approve")).toHaveLength(10);
    expect(answers.filter((answer) => answer === "reject")).toHaveLength(10);
    const vetted = jobs.filter((job) => job.family === "A").map((job) => job.token);
    expect(new Set(vetted).size).toBe(vetted.length);
  });

  it("builds rejections around every kind of finding in turn", () => {
    const jobs = draftJobs(candidates, { prefix: "t", count: 30, live: true, pattern: AAB }, seededRng(1));
    const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
    const rejected = jobs.flatMap((job) => {
      const token = byToken.get(job.token);
      if (job.family !== "A" || token === undefined) return [];
      const found = broken(token, job.rule);
      return found.length === 0 ? [] : [found];
    });
    expect(rejected.length).toBe(10);
    rejected.forEach((found, index) => expect(found).toContain(LEADS[index % LEADS.length]));
    expect(new Set(rejected.flat()).size).toBe(LEADS.length);
  });

  it("leaves the venue a real choice: the slippage limit is tighter than the gap between the venues", () => {
    const close = profile(900, { quoteV2: "4999000" });
    const apart = profile(901, { quoteV2: "4900000" });
    expect(venueGapBp(close)).toBe(2);
    expect(venueGapBp(apart)).toBe(200);
    expect(venueGapBp(profile(902))).toBeNull();
    const extra = [close, apart].map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
    const all = [...extra, ...candidates];
    const byToken = new Map(all.map((candidate) => [candidate.profile.token, candidate.profile]));
    const jobs = draftJobs(all, { prefix: "t", count: 30, live: true, pattern: AAB }, seededRng(4)).filter((job) => job.family === "B");
    let onBoth = 0;
    for (const job of jobs) {
      const token = byToken.get(job.token);
      if (token === undefined) throw new Error(`${job.token} is not a candidate`);
      const gap = venueGapBp(token);
      expect(job.token).not.toBe(close.token);
      if (gap === null) continue;
      onBoth += 1;
      expect(job.rule.maxSlippageBp * 1.25).toBeLessThanOrEqual(gap);
    }
    expect(onBoth).toBeGreaterThanOrEqual(4);
  });

  it("uses a token the desk cannot trade only for a rejection", () => {
    const plain = Array.from({ length: 40 }, (_, index) => profile(index, { poolHbar: 5_000 }));
    const dust = Array.from({ length: 6 }, (_, index) => profile(700 + index, { poolHbar: 3, quoteV1: "40", keys: ["wipe", "kyc"] }));
    const all = [...dust, ...plain].map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
    const jobs = draftJobs(all, { prefix: "t", count: 30, live: true, pattern: AAB }, seededRng(2));
    const onDust = jobs.filter((job) => dust.some((token) => token.token === job.token));
    // Only the dust tokens have a wipe or KYC key, so the rejections built around those keys must use them.
    expect(onDust.length).toBeGreaterThanOrEqual(2);
    for (const job of onDust) {
      if (job.family !== "A") throw new Error(`${job.id} trades a token that cannot be traded fairly`);
      const token = dust.find((candidate) => candidate.token === job.token);
      const found = token === undefined ? [] : broken(token, job.rule);
      expect(found.some((code) => code === "wipe_key" || code === "kyc_key")).toBe(true);
    }
  });

  it("spreads execution jobs over tokens and never repeats a token with the same size", () => {
    const jobs = draftJobs(candidates, { prefix: "t", count: 30, live: true, pattern: AAB }, seededRng(1)).filter((job) => job.family === "B");
    const pairs = jobs.map((job) => `${job.token}:${job.tradeHbar}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(new Set(jobs.map((job) => job.token)).size).toBeGreaterThanOrEqual(6);
    const quotedOnV2 = new Set(candidates.filter((candidate) => candidate.profile.quoteV2 !== null).map((candidate) => candidate.profile.token));
    const onV2 = jobs.filter((job) => quotedOnV2.has(job.token)).length;
    expect(onV2).toBeGreaterThanOrEqual(4);
    expect(onV2).toBeLessThanOrEqual(6);
  });

  it("makes testnet jobs live and mainnet jobs recorded, or everything recorded; a depth question is always recorded", () => {
    const live = draftJobs(candidates, { prefix: "t", count: 12, live: true, pattern: AABE }, seededRng(2));
    expect(live.some((job) => job.family === "E" && job.network === "testnet")).toBe(true);
    for (const job of live) expect(job.snapshot === null).toBe(job.network === "testnet" && job.family !== "E");
    const recorded = draftJobs(candidates, { prefix: "h", count: 12, live: false, pattern: AABE }, seededRng(2));
    expect(recorded.every((job) => job.snapshot !== null)).toBe(true);
  });

  it("drafts the same set for the same seed, and only from usable tokens", () => {
    const plan = { prefix: "t", count: 9, live: true, pattern: AABE };
    expect(draftJobs(candidates, plan, seededRng(4))).toEqual(draftJobs(candidates, plan, seededRng(4)));
    expect(usable(profile(1, { poolHbar: 10 }))).toBe(false);
    expect(usable(profile(1, { quoteV1: "85" }))).toBe(false);
    expect(usable(profile(1, { pool: null, poolHbar: 0 }))).toBe(false);
    expect(usable(profile(1, { pool: null, poolHbar: 0, quoteV1: null, quoteV2: "5000000" }))).toBe(true);
    expect(() => draftJobs([], { prefix: "t", count: 3, live: true }, seededRng(1))).toThrow("scout more tokens");
  });

  it("asks depth questions in every block of four, of sellable tokens, never the same question twice", () => {
    const jobs = draftJobs(candidates, { prefix: "t", count: 40, live: true, pattern: AABE }, seededRng(3));
    for (const job of jobs) expect(() => deskJobSchema.parse(job)).not.toThrow();
    for (let block = 0; block < 10; block += 1) {
      expect(jobs.slice(block * 4, block * 4 + 4).map((job) => job.family).sort()).toEqual(["A", "A", "B", "E"]);
    }
    const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
    const asked = jobs.flatMap((job) => (job.family === "E" ? [job] : []));
    expect(asked).toHaveLength(10);
    for (const job of asked) {
      const token = byToken.get(job.token);
      expect(token !== undefined && sellable(token)).toBe(true);
      expect([50, 100, 200, 300, 500]).toContain(job.rule.maxImpactBp);
      expect(job.brief).toContain(job.token);
      expect(job.brief).toContain(`${job.rule.maxImpactBp / 100}%`);
      expect(job.brief).toContain("smallest units");
    }
    const questions = asked.map((job) => `${job.token}:${job.rule.maxImpactBp}`);
    expect(new Set(questions).size).toBe(questions.length);
  });

  it("asks again about a used token, with another limit, when no fresh token can answer", () => {
    const few = [profile(1), profile(2, { maxFractionalFeeBp: 100 })].map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
    const jobs = draftJobs(few, { prefix: "t", count: 3, live: true, pattern: ["E"] }, seededRng(5));
    expect(jobs.map((job) => job.token)).toEqual([profile(1).token, profile(1).token, profile(1).token]);
    expect(new Set(jobs.map((job) => (job.family === "E" ? job.rule.maxImpactBp : 0))).size).toBe(3);
    expect(sellable(profile(2, { maxFractionalFeeBp: 100 }))).toBe(false);
    expect(sellable(profile(3, { poolHbar: 10 }))).toBe(false);
    expect(sellable(profile(3, { pool: null, quoteV1: null, quoteV2: "5000000" }))).toBe(false);
    expect(capacityBrief(profile(1), 200, seededRng(1))).toMatch(/^.*TKN1 \(0\.0\.5001\).*2%.*smallest units/);
  });
});

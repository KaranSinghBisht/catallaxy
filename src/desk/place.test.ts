import { describe, expect, it } from "vitest";
import { bestPlan, freezeChecks, planProblem, planYield, ruledOut, type Candidate } from "./place";
import { DOVU, OPEN_PLACE_RULE, POOLS, SAUCE_MAINNET, USDC, WHBAR, YIELDS } from "./testing-place";
import type { PlaceRule, YieldPool } from "./types";

const candidate = (listing: YieldPool): Candidate => {
  const figures = YIELDS[listing.pool];
  if (figures === undefined) throw new Error("no figures");
  return { listing, figures, frozen: listing.tokens.filter((token) => token === USDC) };
};
const ALL = Object.values(POOLS).map(candidate);
const rule = (fields: Partial<PlaceRule>): PlaceRule => ({ ...OPEN_PLACE_RULE, ...fields });
const { sauceHbar, usdcHbar, hbarDovu, isleUsdc } = POOLS;

describe("what a brief rules out", () => {
  it("names the reason: too little locked, a freezable token, impermanent loss", () => {
    expect(ruledOut(candidate(hbarDovu), rule({ minTvlUsd: 100_000 }))).toBe("holds $51,444, below the brief's $100,000");
    expect(ruledOut(candidate(usdcHbar), rule({ noFreeze: true }))).toBe(`holds ${USDC}, which can be frozen`);
    expect(ruledOut(candidate(sauceHbar), rule({ singleOnly: true }))).toBe("holds two tokens, so it carries impermanent loss");
    expect(ruledOut(candidate(sauceHbar), rule({ minTvlUsd: 100_000, noFreeze: true }))).toBeNull();
  });
});

describe("the best plan a brief allows", () => {
  it("is all in the best pool when nothing limits it", () => {
    expect(bestPlan(ALL, OPEN_PLACE_RULE).parts).toEqual([{ pool: isleUsdc.pool, pct: 100 }]);
  });

  it("fills the best allowed pools up to the cap, best first, and keeps the cash the brief asks for", () => {
    const plan = bestPlan(ALL, rule({ noFreeze: true, maxPoolPct: 40, minCashPct: 25 }));
    expect(plan.parts).toEqual([
      { pool: hbarDovu.pool, pct: 40 },
      { pool: sauceHbar.pool, pct: 35 },
      { pool: "cash", pct: 25 },
    ]);
    expect(plan.yieldPct).toBeCloseTo(0.4 * 15.23 + 0.35 * 6.1, 9);
  });

  it("ranks by fees alone when the brief counts only fees", () => {
    const plan = bestPlan(ALL, rule({ feesOnly: true, maxPoolPct: 50, minTvlUsd: 100_000 }));
    expect(plan.parts.map((part) => part.pool)).toEqual([isleUsdc.pool, usdcHbar.pool]);
    expect(plan.yieldPct).toBeCloseTo(0.5 * 32.37 + 0.5 * 4.47, 9);
  });

  it("keeps everything as cash when no allowed pool earns anything", () => {
    expect(bestPlan(ALL, rule({ singleOnly: true, noFreeze: true })).parts).toEqual([{ pool: "cash", pct: 100 }]);
  });
});

describe("a plan that breaks the brief", () => {
  const brief = rule({ noFreeze: true, maxPoolPct: 50, minCashPct: 10 });
  const cases: [string, { pool: string; pct: number }[], string][] = [
    ["does not add up", [{ pool: hbarDovu.pool, pct: 50 }], "the allocation adds up to 50%, not 100%"],
    ["names a pool twice", [{ pool: hbarDovu.pool, pct: 45 }, { pool: hbarDovu.pool, pct: 45 }, { pool: "cash", pct: 10 }], `${hbarDovu.pool} appears twice`],
    ["names a pool not listed", [{ pool: "0000-not-listed", pct: 90 }, { pool: "cash", pct: 10 }], "0000-not-listed is not a pool listed for this job with figures on its date"],
    ["uses a pool the brief rules out", [{ pool: usdcHbar.pool, pct: 50 }, { pool: hbarDovu.pool, pct: 40 }, { pool: "cash", pct: 10 }], `USDC-HBAR (saucerswap-v1) holds ${USDC}, which can be frozen`],
    ["puts too much in one pool", [{ pool: hbarDovu.pool, pct: 60 }, { pool: sauceHbar.pool, pct: 30 }, { pool: "cash", pct: 10 }], "60% in HBAR-DOVU is above the brief's 50% for one pool"],
    ["keeps too little cash", [{ pool: hbarDovu.pool, pct: 50 }, { pool: sauceHbar.pool, pct: 45 }, { pool: "cash", pct: 5 }], "5% as cash is below the brief's 10%"],
  ];
  it.each(cases)("is caught when it %s", (_name, parts, problem) => {
    expect(planProblem(parts, ALL, brief)).toBe(problem);
  });

  it("is not reported when the plan keeps to the brief", () => {
    const parts = [{ pool: hbarDovu.pool, pct: 50 }, { pool: sauceHbar.pool, pct: 40 }, { pool: "cash", pct: 10 }];
    expect(planProblem(parts, ALL, brief)).toBeNull();
    expect(planYield(parts, ALL, false)).toBeCloseTo(0.5 * 15.23 + 0.4 * 6.1, 9);
  });
});

describe("the freeze-key checks a placement needs", () => {
  it("are none when the brief allows freezable tokens", () => {
    expect(freezeChecks(ALL, rule({ maxPoolPct: 50 }))).toEqual([]);
  });

  it("follow the plan, and plan again after a token turns out to be freezable", () => {
    // The plan starts with Isle's USDC pool; USDC can be frozen, so the plan moves to DOVU and SAUCE.
    expect(freezeChecks(ALL, rule({ noFreeze: true, maxPoolPct: 50 }))).toEqual([USDC, WHBAR, DOVU, SAUCE_MAINNET]);
  });
});

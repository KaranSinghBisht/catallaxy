import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { draftPlacement, placeBrief, placeRuleProblem, type PlaceMoment } from "./draft-place";
import { bestPlan, type Candidate } from "./place";
import { OPEN_PLACE_RULE, POOLS, USDC, YIELDS } from "./testing-place";
import { deskJobSchema, type PlaceRule, type YieldPool } from "./types";
import { hederaTokenId } from "./yields";

const candidate = (listing: YieldPool): Candidate => {
  const figures = YIELDS[listing.pool];
  if (figures === undefined) throw new Error("no figures");
  return { listing, figures, frozen: listing.tokens.filter((token) => token === USDC) };
};
const ALL = Object.values(POOLS).map(candidate);
const moment: PlaceMoment = { snapshot: { block: 103_100_009, timestamp: "1796349078.888876358" }, candidates: ALL };
const rule = (fields: Partial<PlaceRule>): PlaceRule => ({ ...OPEN_PLACE_RULE, ...fields });

describe("a drawn placement rule", () => {
  it("is kept when its conditions change which pools the best plan uses", () => {
    expect(placeRuleProblem(ALL, rule({ noFreeze: true, maxPoolPct: 50 }))).toBeNull();
  });

  it("is not kept when its conditions leave the answer as it would be without them", () => {
    // Isle's USDC pool is the best whether or not the brief counts fees only.
    expect(placeRuleProblem(ALL, rule({ feesOnly: true }))).toBe("its conditions do not change the answer");
  });

  it("is not kept when nothing it allows earns anything, or a pool's TVL is near its floor", () => {
    expect(placeRuleProblem(ALL, rule({ singleOnly: true, noFreeze: true }))).toBe("no allowed pool earns anything");
    // Without the freeze condition, a $50,000 floor would leave the answer as it is; with it, HBAR-DOVU's $51,444 is too close to call.
    expect(placeRuleProblem(ALL, rule({ minTvlUsd: 50_000, noFreeze: true }))).toBe("a pool's TVL is close to the floor");
  });
});

describe("a drafted placement", () => {
  it("is a valid job at the moment, listing every pool, with a brief that states each condition", () => {
    const taken = new Set<string>();
    const job = draftPlacement([moment], "t07", taken, seededRng(3));
    expect(job).not.toBeNull();
    const parsed = deskJobSchema.parse(job);
    if (parsed.family !== "C") throw new Error("not a placement");
    expect(parsed.pools).toHaveLength(4);
    expect(placeRuleProblem(ALL, parsed.rule)).toBeNull();
    expect(bestPlan(ALL, parsed.rule).yieldPct).toBeGreaterThan(0);
    expect(taken.size).toBe(1);
  });

  it("states every condition of its rule in the brief", () => {
    const brief = placeBrief(200, rule({ noFreeze: true, minTvlUsd: 25_000, singleOnly: true, feesOnly: true, maxPoolPct: 40, minCashPct: 20 }), seededRng(5));
    expect(brief).toMatch(/200 HBAR/);
    expect(brief).toMatch(/freeze/);
    expect(brief).toMatch(/\$25,000/);
    expect(brief).toMatch(/impermanent loss/);
    expect(brief).toMatch(/reward tokens|Reward tokens/);
    expect(brief).toMatch(/40%/);
    expect(brief).toMatch(/20%/);
    expect(brief.length).toBeLessThanOrEqual(600);
  });

  it("never repeats a rule at the same moment", () => {
    const taken = new Set<string>();
    const rng = seededRng(11);
    const jobs = Array.from({ length: 6 }, (_, index) => draftPlacement([moment], `t${index}`, taken, rng));
    const rules = jobs.map((job) => JSON.stringify(job?.family === "C" ? job.rule : null));
    expect(new Set(rules).size).toBe(rules.length);
  });
});

describe("DeFiLlama's token addresses", () => {
  it("become Hedera token IDs, and anything else is not named", () => {
    expect(hederaTokenId("0.0.456858")).toBe("0.0.456858");
    expect(hederaTokenId("0x000000000000000000000000000000000006f89a")).toBe("0.0.456858");
    expect(hederaTokenId("0x9ce723aaaaaaaaaaaaaaaaaaaaaaaaaaaa9ce723")).toBeNull();
  });
});

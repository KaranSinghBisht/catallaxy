import { describe, expect, it } from "vitest";
import { sellCapacity, v1SellOut } from "./checker/capacity";
import { exceeds, hbarDrain, pctOf, priceDrop, reservesOf, reviewTruth, sellImpact, type Reserves } from "./review";
import type { ReviewRule } from "./types";

/** Bought when the pool held 10,000 HBAR against 500 million units: 2,000 tinybars a unit. */
const then: Reserves = { hbar: 1_000_000_000_000n, token: 500_000_000n };
/** Since then the price fell 40% and the pool lost 30% of its HBAR. */
const fell: Reserves = { hbar: 700_000_000_000n, token: 583_333_333n };
const NONE: ReviewRule = { exitDropPct: null, reduceDrainPct: null, reduceImpactPct: null };

describe("a pool's change since a purchase", () => {
  it("measures the price drop and the HBAR drain in exact integers", () => {
    const now = { hbar: 500_000_000_000n, token: 1_000_000_000n }; // half the HBAR, twice the tokens
    expect(pctOf(priceDrop(then, now))).toBe(75);
    expect(pctOf(hbarDrain(then, now))).toBe(50);
    expect(pctOf(priceDrop(now, then))).toBe(-300); // a rise is a negative drop
  });

  it("compares with a limit without rounding: exactly the limit does not break it", () => {
    expect(exceeds({ num: 2n, den: 10n }, 20)).toBe(false);
    expect(exceeds({ num: 2_000_001n, den: 10_000_000n }, 20)).toBe(true);
    expect(exceeds({ num: 9n, den: 10n }, null)).toBe(false);
  });

  it("prices a sale as family E does: selling the capacity for p moves the price by p", () => {
    const reserves = { hbar: 7_546_041_666_882n, token: 4_290_517_791_946n };
    for (const bp of [50, 200, 500]) {
      const impact = sellImpact(sellCapacity(reserves.token, bp), reserves);
      expect(Math.abs(Number((impact.num * 10_000n) / impact.den) - bp)).toBeLessThanOrEqual(1);
    }
    const units = 100_000_000_000n;
    const average = Number(v1SellOut(units, reserves.token, reserves.hbar)) / Number(units);
    const tiny = (997 * Number(reserves.hbar)) / (1000 * Number(reserves.token));
    expect(pctOf(sellImpact(units, reserves))).toBeCloseTo((1 - average / tiny) * 100, 1);
  });

  it("reads no reserves from a missing or empty pool", () => {
    expect(reservesOf({ pool: null, hbarTinybars: "5", tokenUnits: "5" })).toBeNull();
    expect(reservesOf({ pool: "0.0.1", hbarTinybars: "0", tokenUnits: "5" })).toBeNull();
    expect(reservesOf({ pool: "0.0.1", hbarTinybars: "5", tokenUnits: "7" })).toEqual({ hbar: 5n, token: 7n });
  });
});

describe("the right verdict on a position", () => {
  it("exits on a price drop past the limit and names every red flag present", () => {
    expect(reviewTruth({ ...NONE, exitDropPct: 25, reduceDrainPct: 20 }, 1n, then, fell)).toMatchObject({ decision: "exit", flags: ["price_drop", "liquidity_drain"] });
  });

  it("reduces on a drained pool or a costly sale when the price holds", () => {
    expect(reviewTruth({ ...NONE, exitDropPct: 50, reduceDrainPct: 20 }, 1n, then, fell)).toMatchObject({ decision: "reduce", flags: ["liquidity_drain"] });
    const big = reviewTruth({ ...NONE, reduceImpactPct: 5 }, 100_000_000n, then, then); // a fifth of the pool's tokens
    expect(big).toMatchObject({ decision: "reduce", flags: ["price_impact"] });
    expect(big.change.impactPct).toBeCloseTo(16.6, 0);
  });

  it("keeps when no condition the brief sets is broken", () => {
    expect(reviewTruth({ exitDropPct: 50, reduceDrainPct: 40, reduceImpactPct: 5 }, 1_000n, then, fell)).toMatchObject({ decision: "keep", flags: [] });
  });
});

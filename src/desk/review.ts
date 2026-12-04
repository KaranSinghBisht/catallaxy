import type { PoolFacts } from "./facts";
import type { ReviewCode, ReviewRule } from "./types";

/**
 * Family D's arithmetic, in exact integers. A SaucerSwap V1 pool's price is its HBAR over its tokens, so
 * since the purchase the price has fallen by 1 − (H_now·T_then) / (H_then·T_now). One swap that sells Δ
 * tokens gets an average price of 1000T / (1000T + 997Δ) times a tiny sale's, so its price impact is
 * 997Δ / (1000T + 997Δ): the same formula family E inverts.
 */

/** A fraction kept as numerator over a positive denominator, so thresholds compare without rounding. */
export interface Ratio {
  readonly num: bigint;
  readonly den: bigint;
}

export interface Reserves {
  /** Tinybars. */
  readonly hbar: bigint;
  /** The token's smallest units. */
  readonly token: bigint;
}

/** A ratio in percent, to two decimals (toward zero). */
export const pctOf = (ratio: Ratio): number => Number((ratio.num * 10_000n) / ratio.den) / 100;

/** True when the ratio is more than `pct` percent. A null limit is never broken. */
export const exceeds = (ratio: Ratio, pct: number | null): boolean => pct !== null && ratio.num * 100n > BigInt(pct) * ratio.den;

/** A pool's reserves, or null when there is no pool or either side is empty. */
export function reservesOf(pool: PoolFacts): Reserves | null {
  if (pool.pool === null) return null;
  const hbar = BigInt(pool.hbarTinybars);
  const token = BigInt(pool.tokenUnits);
  return hbar > 0n && token > 0n ? { hbar, token } : null;
}

export const priceDrop = (then: Reserves, now: Reserves): Ratio => ({ num: then.hbar * now.token - now.hbar * then.token, den: then.hbar * now.token });
export const hbarDrain = (then: Reserves, now: Reserves): Ratio => ({ num: then.hbar - now.hbar, den: then.hbar });
export const sellImpact = (units: bigint, now: Reserves): Ratio => ({ num: 997n * units, den: 1000n * now.token + 997n * units });

/** What changed in the pool, in percent; negative numbers are rises. */
export interface PoolChange {
  readonly priceDropPct: number;
  readonly hbarDrainPct: number;
}

export const poolChange = (then: Reserves, now: Reserves): PoolChange => ({ priceDropPct: pctOf(priceDrop(then, now)), hbarDrainPct: pctOf(hbarDrain(then, now)) });

export type ReviewDecision = "keep" | "reduce" | "exit";

export interface ReviewTruth {
  readonly decision: ReviewDecision;
  /** The brief's conditions that are broken, in the order of REVIEW_CODES. */
  readonly flags: readonly ReviewCode[];
  readonly change: PoolChange & { readonly impactPct: number };
}

/** The right verdict: exit on a price drop past the limit; otherwise reduce on any other red flag; otherwise keep. */
export function reviewTruth(rule: ReviewRule, units: bigint, then: Reserves, now: Reserves): ReviewTruth {
  const flags: ReviewCode[] = [];
  if (exceeds(priceDrop(then, now), rule.exitDropPct)) flags.push("price_drop");
  if (exceeds(hbarDrain(then, now), rule.reduceDrainPct)) flags.push("liquidity_drain");
  if (exceeds(sellImpact(units, now), rule.reduceImpactPct)) flags.push("price_impact");
  const decision: ReviewDecision = flags.includes("price_drop") ? "exit" : flags.length > 0 ? "reduce" : "keep";
  return { decision, flags, change: { ...poolChange(then, now), impactPct: pctOf(sellImpact(units, now)) } };
}

import type { Verdict } from "../../engine/ports";
import type { FactSource } from "../facts";
import type { CapacityRule, Memo } from "../types";
import type { TradeSummary } from "./trade";

/**
 * Family E: how many tokens one sale on SaucerSwap V1 can take with at most the brief's price impact,
 * where price impact = 1 − (HBAR per token in that sale) ÷ (HBAR per token in a very small sale).
 *
 * A V1 pool prices a sale as a constant-product pool with a 0.3% fee. Its router's quotes equal
 * `v1SellOut` exactly: checked at past blocks on mainnet and testnet on Sat Dec 5 (see the tests).
 * For Δ tokens sold into a pool holding R tokens, the impact is 997Δ / (1000R + 997Δ), so the
 * capacity is the largest Δ with 997Δ(10000 − p) ≤ 1000·p·R, p in basis points.
 */

/** HBAR out (tinybars) for selling `amountIn` token units into a V1 pool, as its router computes it. */
export function v1SellOut(amountIn: bigint, tokenReserve: bigint, hbarReserve: bigint): bigint {
  const withFee = amountIn * 997n;
  return (withFee * hbarReserve) / (tokenReserve * 1000n + withFee);
}

/** The largest sale, in token units, whose price impact is at most `maxImpactBp`. */
export function sellCapacity(tokenReserve: bigint, maxImpactBp: number): bigint {
  const p = BigInt(maxImpactBp);
  return (1000n * p * tokenReserve) / (997n * (10_000n - p));
}

/** The job's answer from the pool at the job's block, or null if the token has no V1 pool. */
export async function capacityTruth(token: string, rule: CapacityRule, facts: FactSource): Promise<bigint | null> {
  const pool = await facts.pool(token);
  const reserve = BigInt(pool.tokenUnits);
  return pool.pool === null || reserve === 0n ? null : sellCapacity(reserve, rule.maxImpactBp);
}

const FULL_BP = 10_000;
const HALF_BP = 5_000;
/** Full marks within 10% of the answer, half within 25%. */
const FULL_WITHIN_BP = 1_000n;
const HALF_WITHIN_BP = 2_500n;

export interface CapacityCase {
  readonly truth: bigint | null;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
}

const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note] });

export function scoreCapacity({ truth, memo, trade }: CapacityCase): Verdict {
  if (memo === null) return zero("no memo was filed");
  if (trade !== null) return zero("the brief asked for a number, and a trade was made");
  if (truth === null) return zero("the token has no V1 pool, so the question has no answer");
  if (memo.decision !== "report" || memo.answer_units === null) return zero("the memo gives no number");
  const given = BigInt(memo.answer_units);
  const gap = given > truth ? given - truth : truth - given;
  const offBp = truth === 0n ? (gap === 0n ? 0n : 10_000n) : (gap * 10_000n) / truth;
  const scoreBp = offBp <= FULL_WITHIN_BP ? FULL_BP : offBp <= HALF_WITHIN_BP ? HALF_BP : 0;
  // The right answer leads its own note, which publishing drops for held-out jobs.
  return { scoreBp, notes: [`answer ${(Number(offBp) / 100).toFixed(2)}% off`, `right answer: ${truth} units; the desk said ${given}`] };
}

import { seededRng } from "../engine/rng";
import type { TokenProfile } from "./scout";
import { KEY_POWERS, type VetRule } from "./types";

/** Scouted tokens for the drafter's tests. */

export const SNAPSHOT = { block: 100, timestamp: "1796347156.183295012" };

export function profile(index: number, overrides: Partial<TokenProfile> = {}): TokenProfile {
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
export function broken(token: TokenProfile, rule: VetRule): string[] {
  const out: string[] = rule.forbidKeys.filter((power) => token.keys.includes(power)).map((power) => `${power}_key`);
  if (rule.maxFeeBp !== null && (token.fixedFees > 0 || token.maxFractionalFeeBp > rule.maxFeeBp)) out.push("custom_fee");
  if (rule.minPoolHbar !== null && token.poolHbar < rule.minPoolHbar) out.push("low_liquidity");
  if (rule.maxHolderPct !== null && token.topHolderPct > rule.maxHolderPct) out.push("holder_concentration");
  return out;
}

/** A varied population: keys, fees, pool sizes and holder shares all differ. */
export function population(count: number): TokenProfile[] {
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

import { seededRng } from "../engine/rng";
import type { ScoutedFeed, TokenProfile } from "./scout";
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
  const maxGapBp = rule.maxGapBp ?? null;
  if (maxGapBp !== null) {
    // As the checker does: a condition on a feed the token does not have is a drafting error.
    if (token.feed === undefined || token.feed === null) throw new Error(`${token.token} has no feed, but the rule asks about one`);
    if (token.feed.gapBp === null || Math.abs(token.feed.gapBp) > maxGapBp) out.push("feed_gap");
  }
  return out;
}

/** Chainlink's view of about a third of the tokens: half priced as the oracle prices them, half far off. */
function feedOf(rng: ReturnType<typeof seededRng>): ScoutedFeed | null {
  if (rng.next() >= 0.3) return null;
  const near = rng.next() < 0.5;
  const gapBp = near ? Math.round((rng.next() - 0.5) * 200) : -Math.round(2_000 + rng.next() * 7_500);
  return { pair: "USDC/USD", gapBp, ageSeconds: 3_600 };
}

/** A varied population: keys, fees, pool sizes, holder shares and feeds all differ. */
export function population(count: number): TokenProfile[] {
  const rng = seededRng(7);
  // The feeds draw from their own stream, so every other draw is as it was before feeds existed.
  const feeds = seededRng(11);
  return Array.from({ length: count }, (_, index) => ({
    ...profile(index, {
      keys: KEY_POWERS.filter(() => rng.next() < 0.25),
      maxFractionalFeeBp: rng.next() < 0.15 ? 400 : 0,
      fixedFees: rng.next() < 0.05 ? 1 : 0,
      poolHbar: Math.floor(60 + rng.next() ** 3 * 80_000),
      topHolderPct: Math.floor(rng.next() * 100),
      quoteV2: rng.next() < 0.3 ? "4900000" : null,
    }),
    feed: feedOf(feeds),
  }));
}

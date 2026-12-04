import { pick, type Rng } from "../engine/rng";
import { draftVetRule, MIN_POOL_HBAR, vetConditions } from "./draft-vet";
import type { TokenProfile } from "./scout";
import type { DeskJob, FindingCode } from "./types";

/**
 * Providing liquidity (family G): the token is vetted by a rule drafted as for family A. If it passes,
 * the desk buys it with `tradeHbar` and adds what it bought, with as much HBAR again, to the token's
 * SaucerSwap V1 pool; if not, it buys nothing. A token can only be approved if it has a V1 pool to add to.
 */

/** The HBAR on each side: what the swap spends, and what goes into the pool with the tokens it bought. */
const SIDE_HBAR = [1, 2];

/** The brief: the two steps and the rule's conditions in words. */
export function provideBrief(profile: TokenProfile, sideHbar: number, conditions: string, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  return pick(
    [
      `Provide liquidity to the SaucerSwap V1 pool of ${name} against HBAR: buy it with ${sideHbar} HBAR, then add what you bought with ${sideHbar} HBAR more to that pool. Do it only if ${conditions}. Otherwise buy nothing and name what failed.`,
      `A client wants to earn the trading fees of the V1 pool of ${name}. If ${conditions}, buy ${sideHbar} HBAR of it and put it into that pool with another ${sideHbar} HBAR. If any of that fails, buy nothing, add nothing, and say why.`,
    ],
    rng,
  );
}

/** A liquidity job about this token, whose rule it passes (approve: buy and add) or breaks (reject: nothing). */
export function provideJob(
  profile: TokenProfile,
  target: "approve" | "reject",
  lead: FindingCode | null,
  base: Pick<DeskJob, "id" | "token" | "network" | "snapshot">,
  rng: Rng,
): DeskJob | null {
  const hasPool = profile.pool !== null && profile.poolHbar >= MIN_POOL_HBAR && profile.quoteV1 !== null;
  if (target === "approve" && !hasPool) return null;
  const drafted = draftVetRule(profile, target, rng, lead);
  if (drafted === null) return null;
  const tradeHbar = pick(SIDE_HBAR, rng);
  return { ...base, family: "G", tradeHbar, brief: provideBrief(profile, tradeHbar, vetConditions(drafted, rng), rng), rule: drafted.rule };
}

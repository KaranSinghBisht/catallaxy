import { hbar } from "../../engine/money";
import type { FactSource, TokenFacts } from "../facts";
import { feedCheck } from "../feeds";
import type { FindingCode, VetRule } from "../types";

/** The right answer to a vetting job, worked out from the same facts the tools showed. */
export interface VetTruth {
  readonly decision: "approve" | "reject";
  readonly findings: readonly FindingCode[];
}

/** Any fixed fee breaks a limit given in percent; a fractional fee breaks it when it is larger. */
function breaksFeeLimit(token: TokenFacts, maxFeeBp: number): boolean {
  if (token.custom_fees.fixed_fees.length > 0) return true;
  return token.custom_fees.fractional_fees.some((fee) => fee.amount.numerator * 10_000 > maxFeeBp * fee.amount.denominator);
}

/** The oracle conditions: a pool price too far from Chainlink's (or no V1 price at all), and a feed too old. */
async function feedFindings(tokenId: string, rule: VetRule, facts: FactSource, network: "testnet" | "mainnet"): Promise<FindingCode[]> {
  const maxGapBp = rule.maxGapBp ?? null;
  const maxAgeHours = rule.maxFeedAgeHours ?? null;
  if (maxGapBp === null && maxAgeHours === null) return [];
  const check = await feedCheck(facts, network, tokenId);
  if (check === null) throw new Error(`the rule asks about Chainlink's price of ${tokenId}, but no feed covers it on ${network}`);
  const findings: FindingCode[] = [];
  if (maxGapBp !== null && (check.gapBp === null || Math.abs(check.gapBp) > maxGapBp)) findings.push("feed_gap");
  if (maxAgeHours !== null && check.ageSeconds > maxAgeHours * 3_600) findings.push("feed_stale");
  return findings;
}

export async function vetTruth(tokenId: string, rule: VetRule, facts: FactSource, network: "testnet" | "mainnet"): Promise<VetTruth> {
  const token = await facts.token(tokenId);
  if (token === null) throw new Error(`the job's token ${tokenId} does not exist`);
  const findings: FindingCode[] = [];
  for (const power of rule.forbidKeys) {
    if (token[`${power}_key`] !== null) findings.push(`${power}_key`);
  }
  if (rule.maxFeeBp !== null && breaksFeeLimit(token, rule.maxFeeBp)) findings.push("custom_fee");

  const pool = await facts.pool(tokenId);
  if (rule.minPoolHbar !== null && BigInt(pool.hbarTinybars) < BigInt(hbar(rule.minPoolHbar))) findings.push("low_liquidity");
  if (rule.maxHolderPct !== null) {
    const largest = (await facts.holders(tokenId)).find((holder) => holder.account !== pool.pool);
    if (largest !== undefined && largest.pct > rule.maxHolderPct) findings.push("holder_concentration");
  }
  findings.push(...(await feedFindings(tokenId, rule, facts, network)));
  return { decision: findings.length === 0 ? "approve" : "reject", findings };
}

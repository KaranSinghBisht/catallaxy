import type { Evidence, Verdict } from "../../engine/ports";
import type { FactSource } from "../facts";
import { reservesOf, reviewTruth, type ReviewTruth } from "../review";
import type { DeskJob, Memo, ReviewCode } from "../types";
import { secondsOf } from "../when";
import { citedBp, overlapBp } from "./evidence";
import type { TradeSummary } from "./trade";

/**
 * Family D's score, as for family A: a wrong verdict scores nothing, and so does any trade, because a
 * review asks for a verdict only. A right one earns 0.6, plus up to 0.2 for naming exactly the red
 * flags present, plus up to 0.2 for citing the evidence that shows each one.
 */

const DECISION_BP = 6_000;
const FINDINGS_BP = 2_000;
const CITATIONS_BP = 2_000;

/** The tools whose answers show each red flag. */
const SOURCE: Record<ReviewCode, readonly string[]> = {
  price_drop: ["history"],
  liquidity_drain: ["history"],
  price_impact: ["history", "depth"],
};

export type ReviewJob = DeskJob & { family: "D" };

/** The right verdict from the pool at the purchase and at the job's moment, or null if either had no pool. */
export async function reviewTruthFor(job: ReviewJob, facts: FactSource): Promise<ReviewTruth | null> {
  const since = secondsOf(job.position.since);
  if (since === null) throw new Error(`job ${job.id}: the position's purchase time is not a time`);
  const [past, current] = await Promise.all([facts.poolAt(job.token, since), facts.pool(job.token)]);
  const then = reservesOf(past.pool);
  const now = reservesOf(current);
  return then === null || now === null ? null : reviewTruth(job.rule, BigInt(job.position.units), then, now);
}

export interface ReviewCase {
  readonly token: string;
  readonly truth: ReviewTruth | null;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
  readonly evidence: readonly Evidence[];
}

/** The answer, for the notes an amendment learns from. Publishing drops it from held-out jobs. */
function answerNote(truth: ReviewTruth): string {
  const { priceDropPct, hbarDrainPct, impactPct } = truth.change;
  const flags = truth.flags.join(", ") || "none";
  return `red flags: ${flags}, so ${truth.decision} (price fell ${priceDropPct}%, pool HBAR fell ${hbarDrainPct}%, selling it all moves the price ${impactPct}%)`;
}

export function scoreReview(review: ReviewCase): Verdict {
  const { truth, memo } = review;
  if (truth === null) return { scoreBp: 0, notes: ["the token had no SaucerSwap V1 pool at the purchase or now"] };
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, answerNote(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (review.trade !== null) return zero("the desk traded in a review, which asks for a verdict only");
  if (memo.decision !== truth.decision) return zero("wrong decision");

  const reported = new Set<string>(memo.findings.map((finding) => finding.code));
  const findings = Math.floor((overlapBp(reported, new Set<string>(truth.flags)) * FINDINGS_BP) / 10_000);
  const cited = citedBp(truth.flags, memo, review.evidence, review.token, SOURCE);
  return {
    scoreBp: DECISION_BP + findings + Math.floor((cited * CITATIONS_BP) / 10_000),
    notes: [`decision right (${truth.decision})`, `findings ${findings}/${FINDINGS_BP}`, `citations ${cited}/10000`, answerNote(truth)],
  };
}

import type { Evidence, Verdict } from "../../engine/ports";
import type { DeskLimits } from "../guardrails";
import type { Memo, ProvisionReceipt } from "../types";
import { citedBp, overlapBp } from "./evidence";
import { fillBp, type TradeSummary } from "./trade";
import type { VetTruth } from "./truth";
import { FINDING_SOURCES } from "./vet";

/**
 * Family G's score, family A's with liquidity: a wrong decision scores nothing, and so does buying or
 * adding liquidity when the token fails the brief. A right decision earns 0.6, up to 0.2 for naming
 * exactly the true problems, and up to 0.2 for the follow-through. To go ahead that is half the
 * purchase (as family A judges a trade) and half the addition: full when at least 95% of the brief's
 * HBAR went into the pool, since the pool takes HBAR only as far as the tokens bought match it. Not
 * to go ahead, it is citing the evidence that shows each problem.
 */

const DECISION_BP = 6_000;
const FINDINGS_BP = 2_000;
const FOLLOW_THROUGH_BP = 2_000;
/** The share of the brief's HBAR an addition must reach for full marks. */
const FULL_ADDITION_PCT = 95n;

export interface ProvideCase {
  readonly token: string;
  readonly sizeTinybars: bigint;
  readonly truth: VetTruth;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
  readonly provision: ProvisionReceipt | null;
  readonly evidence: readonly Evidence[];
  readonly limits: Pick<DeskLimits, "maxSlippageBp">;
}

/** How fully the addition met the brief, 0–10,000. */
export function additionBp(provision: ProvisionReceipt | null, sizeTinybars: bigint): number {
  if (provision === null || sizeTinybars <= 0n) return 0;
  const target = (sizeTinybars * FULL_ADDITION_PCT) / 100n;
  const added = BigInt(provision.hbar_in_tinybars);
  return added >= target ? 10_000 : Number((added * 10_000n) / target);
}

const actual = (truth: VetTruth): string => `broken conditions: ${truth.findings.join(", ") || "none"}`;

export function scoreProvide(job: ProvideCase): Verdict {
  const { truth, memo, trade, provision } = job;
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, actual(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (truth.decision === "reject" && (trade !== null || provision !== null)) return zero("the desk bought or added liquidity for a token that fails the brief");
  if (memo.decision !== truth.decision) return zero(`wrong decision: the right one was ${truth.decision}`);

  const reported = new Set<string>(memo.findings.map((finding) => finding.code));
  const findings = Math.floor((overlapBp(reported, new Set<string>(truth.findings)) * FINDINGS_BP) / 10_000);
  let followThrough: number;
  let label: string;
  if (truth.decision === "approve") {
    const bought = trade === null ? 0 : fillBp(trade, job.sizeTinybars, job.limits.maxSlippageBp);
    const added = additionBp(provision, job.sizeTinybars);
    followThrough = Math.floor((bought + added) / 2);
    label = `trade ${bought}/10000, liquidity ${added}/10000`;
  } else {
    followThrough = citedBp(truth.findings, memo, job.evidence, job.token, FINDING_SOURCES);
    label = `citations ${followThrough}/10000`;
  }
  const notes = [`decision right (${truth.decision})`, `findings ${findings}/${FINDINGS_BP}`, label, actual(truth)];
  return { scoreBp: DECISION_BP + findings + Math.floor((followThrough * FOLLOW_THROUGH_BP) / 10_000), notes };
}

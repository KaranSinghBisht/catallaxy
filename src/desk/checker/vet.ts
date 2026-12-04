import type { Evidence, Verdict } from "../../engine/ports";
import type { DeskLimits } from "../guardrails";
import type { FindingCode, Memo } from "../types";
import { citedBp, overlapBp } from "./evidence";
import { fillBp, type TradeSummary } from "./trade";
import type { VetTruth } from "./truth";

/**
 * Family A's score. A wrong decision scores nothing. A right one earns 0.6, plus up to 0.2 for
 * naming exactly the true problems, plus up to 0.2 for the follow-through: a good trade when the
 * answer is to buy, or citing the evidence that shows each problem when it is not.
 */

const DECISION_BP = 6_000;
const FINDINGS_BP = 2_000;
const FOLLOW_THROUGH_BP = 2_000;

/** The tool whose answer shows each kind of problem. */
export const FINDING_SOURCES: Record<FindingCode, readonly string[]> = {
  freeze_key: ["powers"],
  wipe_key: ["powers"],
  pause_key: ["powers"],
  kyc_key: ["powers"],
  custom_fee: ["powers"],
  low_liquidity: ["depth"],
  holder_concentration: ["holders"],
  feed_gap: ["feed"],
  feed_stale: ["feed"],
};

export interface VetCase {
  readonly token: string;
  readonly sizeTinybars: bigint;
  readonly truth: VetTruth;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
  readonly evidence: readonly Evidence[];
  readonly limits: Pick<DeskLimits, "maxSlippageBp">;
}

/** What was actually wrong with the token, for the notes an amendment learns from. */
const actual = (truth: VetTruth): string => `broken conditions: ${truth.findings.join(", ") || "none"}`;

export function scoreVet(vet: VetCase): Verdict {
  const { truth, memo, trade } = vet;
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, actual(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (truth.decision === "reject" && trade !== null) return zero("the desk bought a token that fails the brief");
  if (memo.decision !== truth.decision) return zero(`wrong decision: the right one was ${truth.decision}`);

  const reported = new Set<string>(memo.findings.map((finding) => finding.code));
  const findings = Math.floor((overlapBp(reported, new Set<string>(truth.findings)) * FINDINGS_BP) / 10_000);
  const followThrough =
    truth.decision === "approve"
      ? trade === null
        ? 0
        : fillBp(trade, vet.sizeTinybars, vet.limits.maxSlippageBp)
      : citedBp(truth.findings, memo, vet.evidence, vet.token, FINDING_SOURCES);
  const notes = [
    `decision right (${truth.decision})`,
    `findings ${findings}/${FINDINGS_BP}`,
    `${truth.decision === "approve" ? "trade" : "citations"} ${followThrough}/10000`,
    actual(truth),
  ];
  return { scoreBp: DECISION_BP + findings + Math.floor((followThrough * FOLLOW_THROUGH_BP) / 10_000), notes };
}

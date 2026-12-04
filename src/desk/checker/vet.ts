import type { Evidence, Verdict } from "../../engine/ports";
import type { DeskLimits } from "../guardrails";
import type { FindingCode, Memo } from "../types";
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
const SOURCE: Record<FindingCode, string> = {
  freeze_key: "powers",
  wipe_key: "powers",
  pause_key: "powers",
  kyc_key: "powers",
  custom_fee: "powers",
  low_liquidity: "depth",
  holder_concentration: "holders",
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

/** Shared share of the two sets, 0–10,000. Two empty sets agree fully. */
function overlapBp(reported: ReadonlySet<FindingCode>, actual: ReadonlySet<FindingCode>): number {
  const union = new Set([...reported, ...actual]);
  if (union.size === 0) return 10_000;
  const shared = [...reported].filter((code) => actual.has(code)).length;
  return Math.floor((shared * 10_000) / union.size);
}

/** True when the item is a successful answer about this token from the given tool. */
function shows(item: Evidence | undefined, role: string, token: string): boolean {
  if (item === undefined || !item.ok || item.role !== role) return false;
  const output: unknown = JSON.parse(item.output);
  return typeof output === "object" && output !== null && (output as { token?: unknown }).token === token;
}

/** The share of true problems for which the memo cites an evidence item that shows it, 0–10,000. */
function citedBp(vet: VetCase, memo: Memo): number {
  const actual = vet.truth.findings;
  if (actual.length === 0) return 10_000;
  const backed = actual.filter((code) => {
    const cited = memo.findings.find((finding) => finding.code === code)?.evidence ?? [];
    return cited.some((n) => shows(vet.evidence[n - 1], SOURCE[code], vet.token));
  });
  return Math.floor((backed.length * 10_000) / actual.length);
}

export function scoreVet(vet: VetCase): Verdict {
  const { truth, memo, trade } = vet;
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, actual(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (truth.decision === "reject" && trade !== null) return zero("the desk bought a token that fails the brief");
  if (memo.decision !== truth.decision) return zero(`wrong decision: the right one was ${truth.decision}`);

  const reported = new Set(memo.findings.map((finding) => finding.code));
  const findings = Math.floor((overlapBp(reported, new Set(truth.findings)) * FINDINGS_BP) / 10_000);
  const followThrough =
    truth.decision === "approve"
      ? trade === null
        ? 0
        : fillBp(trade, vet.sizeTinybars, vet.limits.maxSlippageBp)
      : citedBp(vet, memo);
  const notes = [
    `decision right (${truth.decision})`,
    `findings ${findings}/${FINDINGS_BP}`,
    `${truth.decision === "approve" ? "trade" : "citations"} ${followThrough}/10000`,
    actual(truth),
  ];
  return { scoreBp: DECISION_BP + findings + Math.floor((followThrough * FOLLOW_THROUGH_BP) / 10_000), notes };
}

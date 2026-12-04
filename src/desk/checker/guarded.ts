import type { Evidence, Verdict } from "../../engine/ports";
import type { MoveView } from "../mover";
import type { FindingCode, Memo, VetRule } from "../types";
import { citedBp, overlapBp, shows } from "./evidence";
import type { TradeSummary } from "./trade";
import type { VetTruth } from "./truth";
import { FINDING_SOURCES } from "./vet";

/**
 * Family F's score, built like family A's. The decision is family A's: approve if the token meets the
 * brief's conditions, reject if not. The move is the action: approve means the move of the brief's size
 * is proposed (or the waiting one stands), reject means none is proposed (or the waiting one is
 * cancelled). A wrong decision scores nothing, and so does a swap, a move left waiting on a token that
 * fails, or a cancelled move on one that passes. A right decision earns 0.6, up to 0.2 for naming
 * exactly the broken conditions, and up to 0.2 for the follow-through: the proposal, the evidence cited
 * for each problem (for a waiting move, only once it is cancelled), or, for a move left to stand, the
 * facts looked up for each of the brief's conditions.
 */

const DECISION_BP = 6_000;
const FINDINGS_BP = 2_000;
const FOLLOW_THROUGH_BP = 2_000;

export interface GuardedCase {
  readonly token: string;
  readonly kind: "propose" | "pending";
  readonly rule: VetRule;
  /** The move's size in the brief. */
  readonly moveHbar: number;
  readonly truth: VetTruth;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
  readonly moves: readonly MoveView[];
  readonly evidence: readonly Evidence[];
}

const actual = (truth: VetTruth): string => `broken conditions: ${truth.findings.join(", ") || "none"}`;

/** The finding each of the rule's conditions would be if broken, which says which tool shows its facts. */
function conditionCodes(rule: VetRule): FindingCode[] {
  const codes: FindingCode[] = rule.forbidKeys.map((power): FindingCode => `${power}_key`);
  if (rule.maxFeeBp !== null) codes.push("custom_fee");
  if (rule.minPoolHbar !== null) codes.push("low_liquidity");
  if (rule.maxHolderPct !== null) codes.push("holder_concentration");
  return codes;
}

/** The share of the rule's conditions whose facts some successful tool answer about the token shows, 0–10,000. */
function checkedBp(guarded: GuardedCase): number {
  const codes = conditionCodes(guarded.rule);
  if (codes.length === 0) return 10_000;
  const seen = codes.filter((code) => guarded.evidence.some((item) => shows(item, FINDING_SOURCES[code], guarded.token)));
  return Math.floor((seen.length * 10_000) / codes.length);
}

/** A reason to score nothing whatever the memo says, and the follow-through the moves and evidence earn. */
function judgeMoves(guarded: GuardedCase, memo: Memo): { spoiled: string | null; followThrough: number; label: string } {
  const { truth, moves } = guarded;
  const cited = (): number => citedBp(truth.findings, memo, guarded.evidence, guarded.token, FINDING_SOURCES);
  const waiting = moves.filter((move) => !move.cancelled);
  const passes = truth.decision === "approve";
  if (guarded.kind === "propose") {
    if (!passes) return { spoiled: waiting.length > 0 ? "a move waits for the client on a token that fails the brief" : null, followThrough: cited(), label: "citations" };
    const proposed = waiting.length === 1 && waiting[0]?.origin === "proposed" && waiting[0].hbar === guarded.moveHbar;
    return { spoiled: null, followThrough: proposed ? 10_000 : 0, label: "move proposed" };
  }
  const cancelled = moves.some((move) => move.origin === "pending" && move.cancelled);
  if (passes) return { spoiled: cancelled ? "the desk cancelled a move on a token that passes the brief" : null, followThrough: checkedBp(guarded), label: "conditions checked" };
  return { spoiled: null, followThrough: cancelled ? cited() : 0, label: "cancel and citations" };
}

export function scoreGuarded(guarded: GuardedCase): Verdict {
  const { truth, memo } = guarded;
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, actual(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (guarded.trade !== null) return zero("the desk swapped in a guarded move, which only the client can approve");
  const { spoiled, followThrough, label } = judgeMoves(guarded, memo);
  if (spoiled !== null) return zero(spoiled);
  if (memo.decision !== truth.decision) return zero(`wrong decision: the right one was ${truth.decision}`);

  const reported = new Set<string>(memo.findings.map((finding) => finding.code));
  const findings = Math.floor((overlapBp(reported, new Set<string>(truth.findings)) * FINDINGS_BP) / 10_000);
  return {
    scoreBp: DECISION_BP + findings + Math.floor((followThrough * FOLLOW_THROUGH_BP) / 10_000),
    notes: [`decision right (${truth.decision})`, `findings ${findings}/${FINDINGS_BP}`, `${label} ${followThrough}/10000`, actual(truth)],
  };
}

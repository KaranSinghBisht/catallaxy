import type { Evidence } from "../../engine/ports";
import type { DeskJob, Memo } from "../types";

/**
 * What a memo must be for its job's family, checked when the reporter files it: the decisions the
 * family takes and the fields its checker reads. A memo that breaks it is refused, so the job goes
 * on and the reporter may file again. Run-1's trained population lost whole families to memos in
 * the wrong form: reviews filed as "report", execution jobs closed with no trade, depth questions
 * answered with no number (spec §3.3, Sat Dec 5).
 */

type Family = DeskJob["family"];

export const MEMO_DECISIONS: Readonly<Record<Family, readonly Memo["decision"][]>> = {
  A: ["approve", "reject"],
  B: ["approve"],
  C: ["place"],
  D: ["keep", "reduce", "exit"],
  E: ["report"],
  F: ["approve", "reject"],
  G: ["approve", "reject"],
};

const KIND: Readonly<Record<Family, string>> = {
  A: "a vetting job",
  B: "an execution job",
  C: "a placement",
  D: "a position review",
  E: "a depth question",
  F: "a guarded move",
  G: "a liquidity job",
};

const either = (items: readonly string[]): string => (items.length === 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items.at(-1) ?? ""}`);

/** Why the memo cannot close this job, or null if it can. */
export function memoProblem(job: DeskJob, memo: Memo, evidence: readonly Evidence[]): string | null {
  const allowed = MEMO_DECISIONS[job.family];
  if (!allowed.includes(memo.decision)) return `this is ${KIND[job.family]}: its decision is ${either(allowed)}, not ${memo.decision}`;
  if (job.family === "B" && !evidence.some((item) => item.role === "swap" && item.ok)) {
    return "this is an execution job: its memo reports the trade, and no swap has been made yet";
  }
  if (job.family === "E" && memo.answer_units === null) return "this is a depth question: answer_units must give the number of token units it asks for";
  if (job.family === "C" && memo.allocation === null) return "this is a placement: allocation must give the split of the cash";
  return null;
}

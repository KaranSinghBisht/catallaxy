import type { Evidence, JobRecord, Step, Transfer } from "./schemas";

/** Small helpers that arrange one job record for the Floor page. */

/** The evidence produced by a step's winner, if the step produced any. */
export function evidenceForStep(evidence: readonly Evidence[], step: Step): Evidence | null {
  return evidence.find((item) => item.step === step.step) ?? null;
}

export interface PaidTransfer {
  readonly kind: "settlement" | "rent";
  readonly legs: Transfer;
  /** The transaction ID, when the record lists exactly one per transfer. */
  readonly transaction: string | null;
}

/**
 * Settlement transfers then rent transfers. A record lists its transaction IDs in one list, in the
 * order they were sent: a replayed job adds more than there are transfers. So an ID is attached to
 * a transfer only when the counts match; otherwise the transfers show without one.
 */
export function transfersOf(record: JobRecord): PaidTransfer[] {
  const all = [...record.settlement.map((legs) => ({ kind: "settlement" as const, legs })), ...record.rent.map((legs) => ({ kind: "rent" as const, legs }))];
  const paired = all.length === record.transactions.length;
  return all.map((transfer, index) => ({ ...transfer, transaction: paired ? (record.transactions[index] ?? null) : null }));
}

/** Total of a transfer's positive legs: what moved. */
export function movedIn(legs: Transfer): number {
  return legs.reduce((sum, leg) => (leg.amount > 0 ? sum + leg.amount : sum), 0);
}

/** Why a job ended, in words. */
export function endText(end: string): string {
  switch (end) {
    case "final_answer":
      return "The Reporter submitted the memo";
    case "step_limit":
      return "Stopped at the step limit";
    case "nobody_awake":
      return "Nobody woke to act";
    default:
      return end;
  }
}

export function causeText(cause: "job" | "rent"): string {
  return cause === "job" ? "wealth fell below zero after the job" : "could not pay rent";
}

export function methodText(method: "seed" | "mutate" | "amend"): string {
  if (method === "mutate") return "mutated from a rich parent";
  if (method === "amend") return "rewritten from a parent's failure";
  return "starting mind";
}

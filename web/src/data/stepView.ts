import type { StepMsg } from "../mirror/messages";
import type { Step } from "./schemas";

/** One step in the form the auction view draws, whether it came from a trace file or a topic message. */

export interface StepView {
  readonly step: number;
  /** Everyone who woke, in the order the bid ladder shows them: highest bid first. */
  readonly bidders: readonly Bidder[];
  readonly winner: string;
  readonly paidTo: string;
  readonly amount: number;
  readonly final: boolean;
  /** Hash of the full action text, which is stored in the trace file. */
  readonly actionHash: string;
}

export interface Bidder {
  readonly mind: string;
  /** Tinybars; null if the mind woke but has no bid on record. */
  readonly bid: number | null;
}

/** Bidders by bid, highest first, then by ID so the order is stable. A mind with no bid comes last. */
export function bidders(awake: readonly string[], bids: Readonly<Record<string, number>>): Bidder[] {
  const ids = [...new Set([...awake, ...Object.keys(bids)])];
  return ids.map((mind) => ({ mind, bid: Object.hasOwn(bids, mind) ? bids[mind] ?? null : null })).sort((a, b) => (b.bid ?? -1) - (a.bid ?? -1) || (a.mind < b.mind ? -1 : 1));
}

export function fromRecord(step: Step): StepView {
  return { step: step.step, bidders: bidders(step.awake, step.bids), winner: step.winner, paidTo: step.paidTo, amount: step.amount, final: step.final, actionHash: step.actionHash };
}

export function fromMessage(message: StepMsg): StepView {
  return { step: message.s, bidders: bidders([], message.b), winner: message.w, paidTo: message.p, amount: message.x, final: message.f, actionHash: message.h };
}

/** The highest bid among the steps, which the bars of the ladders are drawn against. */
export function highestBid(steps: readonly StepView[]): number {
  return Math.max(1, ...steps.flatMap((step) => step.bidders.map((bidder) => bidder.bid ?? 0)));
}

import type { Evidence } from "../../engine/ports";
import { receiptsOf } from "../guardrails";
import type { SwapReceipt, Venue } from "../types";

/** What the desk actually did in a job, added up from the `swap` tool's receipts. */
export interface TradeSummary {
  readonly receipts: readonly SwapReceipt[];
  readonly hbarIn: bigint;
  readonly tokensOut: bigint;
  /** What the same HBAR would have bought at the better venue's quote, read just before each send. */
  readonly bestOut: bigint;
}

const amount = (text: string | null): bigint => (text === null ? 0n : BigInt(text));

export function tradeSummary(evidence: readonly Evidence[], token: string): TradeSummary | null {
  const receipts = receiptsOf(evidence).filter((receipt) => receipt.token === token);
  if (receipts.length === 0) return null;
  let hbarIn = 0n;
  let tokensOut = 0n;
  let bestOut = 0n;
  for (const receipt of receipts) {
    const v1 = amount(receipt.quotes.v1);
    const v2 = amount(receipt.quotes.v2);
    hbarIn += BigInt(receipt.hbar_in_tinybars);
    tokensOut += BigInt(receipt.tokens_out);
    bestOut += v1 > v2 ? v1 : v2;
  }
  return { receipts, hbarIn, tokensOut, bestOut };
}

/**
 * How good the fill was, 0–10,000: tokens received as a share of the best quote. Zero when the
 * trade is not the size asked for, or the fill is further than `toleranceBp` from the best quote
 * (which is what trading on the worse venue looks like).
 */
export function fillBp(trade: TradeSummary, sizeTinybars: bigint, toleranceBp: number): number {
  if (trade.hbarIn !== sizeTinybars || trade.bestOut === 0n) return 0;
  const ratio = Number((trade.tokensOut * 10_000n) / trade.bestOut);
  if (ratio < 10_000 - toleranceBp) return 0;
  return Math.min(10_000, ratio);
}

/**
 * True when every swap's minimum output was within `limitBp` of the quote at its own venue.
 * The floor is rounded down, as in the desk's own guardrail, so "1% under the quote" in whole
 * units passes.
 */
export function minimumOutEnforces(trade: TradeSummary, limitBp: number): boolean {
  return trade.receipts.every((receipt) => {
    const quote = amount(receipt.quotes[receipt.venue]);
    return BigInt(receipt.min_tokens_out) >= (quote * BigInt(10_000 - limitBp)) / 10_000n;
  });
}

/** The venue every swap used, or null if they differ. */
export function venueOf(trade: TradeSummary): Venue | null {
  const first = trade.receipts[0]?.venue ?? null;
  return trade.receipts.every((receipt) => receipt.venue === first) ? first : null;
}

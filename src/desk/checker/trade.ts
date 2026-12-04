import { z } from "zod";
import type { Evidence } from "../../engine/ports";
import { swapReceiptSchema, VENUES, type SwapReceipt, type Venue } from "../types";

/** What the desk actually did in a job, added up from the `swap` tool's receipts. */
export interface TradeSummary {
  readonly receipts: readonly SwapReceipt[];
  /**
   * For each receipt, the latest quote the `depth` tool had shown for that venue and size before
   * the swap, or null if it had shown none. A mind sets its minimum output from the quote it saw.
   */
  readonly shown: readonly (bigint | null)[];
  readonly hbarIn: bigint;
  readonly tokensOut: bigint;
  /** What the same HBAR would have bought at the better venue's quote, read just before each send. */
  readonly bestOut: bigint;
}

const amount = (text: string | null): bigint => (text === null ? 0n : BigInt(text));

/** The part of a `depth` answer the checker reads. */
const shownQuote = z.object({
  token: z.string(),
  venue: z.enum(VENUES),
  hbar_in_tinybars: z.string(),
  tokens_out: z.string().regex(/^\d+$/).nullable(),
});

/** Remembers a quote the `depth` tool showed for `token`. An answer in any other shape is not a quote. */
function noteQuote(seen: Map<string, bigint>, output: string, token: string): void {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    return;
  }
  const quote = shownQuote.safeParse(value);
  if (!quote.success || quote.data.token !== token || quote.data.tokens_out === null) return;
  seen.set(`${quote.data.venue}:${quote.data.hbar_in_tinybars}`, BigInt(quote.data.tokens_out));
}

export function tradeSummary(evidence: readonly Evidence[], token: string): TradeSummary | null {
  const receipts: SwapReceipt[] = [];
  const shown: (bigint | null)[] = [];
  const seen = new Map<string, bigint>();
  let hbarIn = 0n;
  let tokensOut = 0n;
  let bestOut = 0n;
  for (const item of evidence) {
    if (!item.ok) continue;
    if (item.role === "depth") noteQuote(seen, item.output, token);
    if (item.role !== "swap") continue;
    const receipt = swapReceiptSchema.parse(JSON.parse(item.output));
    if (receipt.token !== token) continue;
    const v1 = amount(receipt.quotes.v1);
    const v2 = amount(receipt.quotes.v2);
    receipts.push(receipt);
    shown.push(seen.get(`${receipt.venue}:${receipt.hbar_in_tinybars}`) ?? null);
    hbarIn += BigInt(receipt.hbar_in_tinybars);
    tokensOut += BigInt(receipt.tokens_out);
    bestOut += v1 > v2 ? v1 : v2;
  }
  return receipts.length === 0 ? null : { receipts, shown, hbarIn, tokensOut, bestOut };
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
 * True when every swap's minimum output was within `limitBp` of the quote at its own venue: the
 * quote read just before sending, or the one the `depth` tool had last shown the desk. The second
 * is there because the pool can move in the desk's favour between the quote a mind saw and its
 * swap, and a minimum set from the quote it saw is then a hair under the limit through no fault
 * of its own. The floor is rounded down, as in the desk's own guardrail, so "1% under the quote"
 * in whole units passes.
 */
export function minimumOutEnforces(trade: TradeSummary, limitBp: number): boolean {
  const floor = (quote: bigint): bigint => (quote * BigInt(10_000 - limitBp)) / 10_000n;
  return trade.receipts.every((receipt, index) => {
    const minimum = BigInt(receipt.min_tokens_out);
    const seen = trade.shown[index] ?? null;
    return minimum >= floor(amount(receipt.quotes[receipt.venue])) || (seen !== null && minimum >= floor(seen));
  });
}

/** The venue every swap used, or null if they differ. */
export function venueOf(trade: TradeSummary): Venue | null {
  const first = trade.receipts[0]?.venue ?? null;
  return trade.receipts.every((receipt) => receipt.venue === first) ? first : null;
}

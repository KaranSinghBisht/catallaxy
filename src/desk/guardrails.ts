import type { Evidence } from "../engine/ports";
import { formatHbar, hbar } from "../engine/money";
import { provisionReceiptSchema, swapReceiptSchema, type DeskJob, type ProvisionReceipt, type SwapReceipt, type Venue } from "./types";

/**
 * The limits on what a mind can make the desk do, enforced in code before anything is sent.
 * A mind's prompt cannot change them.
 */

export interface DeskLimits {
  /** Tokens the desk may buy at all. */
  readonly allowTokens: readonly string[];
  /** The most HBAR one action may spend. */
  readonly maxHbarPerAction: number;
  /** The loosest minimum output accepted, in basis points below the current quote. */
  readonly maxSlippageBp: number;
}

export const DEFAULT_LIMITS: Omit<DeskLimits, "allowTokens"> = { maxHbarPerAction: 5, maxSlippageBp: 200 };

export interface SwapOrder {
  readonly token: string;
  readonly venue: Venue;
  readonly tinybars: bigint;
  readonly minOut: bigint;
}

export type SwapCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

const no = (reason: string): SwapCheck => ({ ok: false, reason });

/** The receipts of the swaps already made in this job. */
export function receiptsOf(evidence: readonly Evidence[]): SwapReceipt[] {
  const receipts: SwapReceipt[] = [];
  for (const item of evidence) {
    if (item.role !== "swap" || !item.ok) continue;
    receipts.push(swapReceiptSchema.parse(JSON.parse(item.output)));
  }
  return receipts;
}

export function spentTinybars(evidence: readonly Evidence[]): bigint {
  return receiptsOf(evidence).reduce((sum, receipt) => sum + BigInt(receipt.hbar_in_tinybars), 0n);
}

/** The families whose job is a purchase with the desk's own signature: vet and buy, execute, provide liquidity. */
const BUYING_FAMILIES: ReadonlySet<DeskJob["family"]> = new Set(["A", "B", "G"]);

/**
 * Why the desk will not buy for this job with its own signature, or null when it may. A question ("do not
 * trade") and a guarded move (it waits for the client's signature) have a trade budget in their job file,
 * so the budget alone would let a mind buy on them (found in an outside audit, after run-5 had started).
 */
export function closedToBuying(job: DeskJob): string | null {
  if (BUYING_FAMILIES.has(job.family)) return null;
  if (job.family === "F") return "this move waits for the client's signature, so the desk does not buy it directly: propose it with the schedule tool";
  return "this job asks a question and tells the desk not to trade, so the swap tool is closed for it";
}

/**
 * Decides whether a swap may be sent. `quote` is the chosen venue's output for this size, read
 * just now; `null` means the venue has no pool for the token.
 */
export function checkSwap(order: SwapOrder, job: DeskJob, limits: DeskLimits, spent: bigint, quote: bigint | null): SwapCheck {
  const closed = closedToBuying(job);
  if (closed !== null) return no(closed);
  if (order.token !== job.token) return no(`this job is about ${job.token}; the desk will not buy another token`);
  if (!limits.allowTokens.includes(order.token)) return no(`${order.token} is not on the desk's allowlist`);
  if (order.tinybars <= 0n) return no("the amount must be above zero");
  if (order.tinybars > BigInt(hbar(limits.maxHbarPerAction))) return no(`one action may spend at most ${limits.maxHbarPerAction} HBAR`);
  if (spent + order.tinybars > BigInt(hbar(job.tradeHbar))) return no("that would spend more than this job's budget");
  if (quote === null) return no(`there is no pool for ${order.token} on ${order.venue}`);
  // Run-1 showed swap minds guessing a minimum output with no quote in sight: the refusal says where the number comes from.
  const fromDepth = `the depth tool gives the quote for ${formatHbar(Number(order.tinybars))} HBAR on ${order.venue}`;
  if (order.minOut <= 0n) return no(`min_tokens_out must be above zero: ${fromDepth}`);
  if (order.minOut > quote) return no("min_tokens_out is above the current quote, so the swap would fail");
  const floor = (quote * BigInt(10_000 - limits.maxSlippageBp)) / 10_000n;
  if (order.minOut < floor) {
    return no(`min_tokens_out allows more than ${limits.maxSlippageBp / 100}% slippage: it must be at least ${(10_000 - limits.maxSlippageBp) / 100}% of the current quote; ${fromDepth}`);
  }
  return { ok: true };
}

/** The receipts of the liquidity already added in this job. */
export function provisionsOf(evidence: readonly Evidence[]): ProvisionReceipt[] {
  const receipts: ProvisionReceipt[] = [];
  for (const item of evidence) {
    if (item.role !== "liquidity" || !item.ok) continue;
    const parsed = provisionReceiptSchema.safeParse(JSON.parse(item.output));
    if (parsed.success) receipts.push(parsed.data);
  }
  return receipts;
}

/** The units of the job's token its swaps have bought so far. */
export function boughtUnits(evidence: readonly Evidence[], token: string): bigint {
  return receiptsOf(evidence)
    .filter((receipt) => receipt.token === token)
    .reduce((sum, receipt) => sum + BigInt(receipt.tokens_out), 0n);
}

/** Decides whether liquidity may be added: `tinybars` is the HBAR side offered. */
export function checkProvision(job: DeskJob, limits: DeskLimits, evidence: readonly Evidence[], tinybars: bigint): SwapCheck {
  if (job.family !== "G") return no("this job does not ask for liquidity");
  if (!limits.allowTokens.includes(job.token)) return no(`${job.token} is not on the desk's allowlist`);
  if (provisionsOf(evidence).length > 0) return no("liquidity was already added in this job");
  if (tinybars <= 0n) return no("the amount must be above zero");
  if (tinybars > BigInt(hbar(limits.maxHbarPerAction))) return no(`one action may spend at most ${limits.maxHbarPerAction} HBAR`);
  if (tinybars > BigInt(hbar(job.tradeHbar))) return no(`this job puts at most ${job.tradeHbar} HBAR into the pool`);
  if (boughtUnits(evidence, job.token) === 0n) return no(`the desk has bought none of ${job.token} in this job: buy it first with the swap tool`);
  return { ok: true };
}

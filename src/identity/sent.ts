import { z } from "zod";
import { ChainError } from "../chain/client";
import type { Hex } from "../chain/evm";
import { mirrorGet } from "../chain/mirror";

/**
 * What became of a registry call sent earlier. The identity command saves a transaction's ID
 * before sending it, so a command stopped between sending and saving the result reads the result
 * back from the mirror node on its next start instead of sending again: sending `register()` twice
 * would give the mind two agents.
 *
 * A transaction the mirror node does not show may still reach consensus until its valid window
 * closes (120 seconds from its valid start, the SDK's default). It counts as never sent only once
 * that window and a minute for the mirror node to catch up have passed.
 */

export const SETTLE_MS = 180_000;

const TRANSACTION_ID = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/;

function parts(transactionId: string): { account: string; seconds: string; nanos: string } {
  const match = TRANSACTION_ID.exec(transactionId);
  if (match === null) throw new Error(`not a transaction ID: ${transactionId}`);
  return { account: match[1] ?? "", seconds: match[2] ?? "", nanos: (match[3] ?? "").padStart(9, "0") };
}

/** "0.0.5@1796425882.221623943" as the mirror node writes it: "0.0.5-1796425882-221623943". */
export function mirrorTransactionId(transactionId: string): string {
  const { account, seconds, nanos } = parts(transactionId);
  return `${account}-${seconds}-${nanos}`;
}

/** When a transaction's valid window opens, in milliseconds since the epoch. */
export function validStartMs(transactionId: string): number {
  const { seconds, nanos } = parts(transactionId);
  return Number(seconds) * 1_000 + Math.floor(Number(nanos) / 1_000_000);
}

export type Outcome =
  | { readonly kind: "success"; readonly callResult: Hex }
  | { readonly kind: "failed"; readonly result: string }
  | { readonly kind: "absent" };

const resultSchema = z.object({ result: z.string(), call_result: z.string().nullable().optional() });

/**
 * The outcome of a contract call sent on Hedera testnet. Throws while the call could still reach
 * consensus, so the caller never sends a second one in that time.
 */
export async function contractOutcome(transactionId: string, nowMs: number = Date.now()): Promise<Outcome> {
  const body = await mirrorGet("testnet", `/api/v1/contracts/results/${mirrorTransactionId(transactionId)}`);
  if (body === null) {
    if (nowMs < validStartMs(transactionId) + SETTLE_MS) {
      throw new ChainError(`transaction ${transactionId} is not on the mirror node yet and could still reach the network; run the command again in three minutes`);
    }
    return { kind: "absent" };
  }
  const parsed = resultSchema.safeParse(body);
  if (!parsed.success) throw new ChainError(`the mirror node's record of ${transactionId} is not readable`);
  if (parsed.data.result !== "SUCCESS") return { kind: "failed", result: parsed.data.result };
  return { kind: "success", callResult: (parsed.data.call_result ?? "0x") as Hex };
}

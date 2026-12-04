import { z } from "zod";
import type { Network } from "./client";
import { ContractRevert, mirrorPost } from "./mirror";

/** Free, read-only contract calls through the mirror node, and Hedera-to-EVM address conversion. */

export type Hex = `0x${string}`;

/** The EVM address of a Hedera entity with shard and realm 0: its number, left-padded ("long-zero"). */
export function longZeroAddress(entityId: string): Hex {
  const match = /^0\.0\.(\d+)$/.exec(entityId);
  if (match?.[1] === undefined) throw new Error(`not a Hedera entity ID: ${entityId}`);
  return `0x${BigInt(match[1]).toString(16).padStart(40, "0")}`;
}

export interface EvmCall {
  readonly to: Hex;
  readonly data: Hex;
  readonly from?: Hex;
  /** Tinybars sent with the call. */
  readonly value?: number;
  readonly gas?: number;
  /** A block number to read the state at; the latest block if left out. */
  readonly block?: number;
}

const resultSchema = z.object({ result: z.string().regex(/^0x[0-9a-fA-F]*$/) });

/**
 * The mirror node's simulation of a call into Hedera's token service sometimes reverts with one of
 * SaucerSwap's "Safe … failed!" reasons when the same call succeeds a moment later: about one V2 quote
 * in five at a fixed mainnet block on Sat Dec 5, 2026 ("Safe token transfer failed!", "Safe mint
 * failed!"). A call that really reverts, such as a swap through a fee tier with no pool, gives no
 * reason, so only these are tried again. Five tries leave about one quote in 3,000 wrongly missing.
 */
const SPURIOUS_REVERT = /Safe [A-Za-z ]+ failed/;
const ATTEMPTS = 5;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a revert is one the simulation gives by chance. */
export const isSpuriousRevert = (error: unknown): boolean => error instanceof ContractRevert && SPURIOUS_REVERT.test(error.message);

async function call(network: Network, request: EvmCall, estimate: boolean): Promise<Hex> {
  const { block, ...rest } = request;
  const body = { ...rest, block: block === undefined ? "latest" : String(block), estimate };
  for (let attempt = 1; ; attempt += 1) {
    try {
      return resultSchema.parse(await mirrorPost(network, "/api/v1/contracts/call", body)).result as Hex;
    } catch (error) {
      if (!isSpuriousRevert(error) || attempt >= ATTEMPTS) throw error;
      await sleep(200 * attempt);
    }
  }
}

/** Runs a contract call without sending a transaction and returns the raw result. */
export const readContract = (network: Network, request: EvmCall): Promise<Hex> => call(network, request, false);

/** Estimates the gas a call would use. */
export async function estimateGas(network: Network, request: EvmCall): Promise<number> {
  return Number(BigInt(await call(network, request, true)));
}

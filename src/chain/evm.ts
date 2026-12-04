import { z } from "zod";
import type { Network } from "./client";
import { mirrorPost } from "./mirror";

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

async function call(network: Network, request: EvmCall, estimate: boolean): Promise<Hex> {
  const { block, ...rest } = request;
  const body = { ...rest, block: block === undefined ? "latest" : String(block), estimate };
  return resultSchema.parse(await mirrorPost(network, "/api/v1/contracts/call", body)).result as Hex;
}

/** Runs a contract call without sending a transaction and returns the raw result. */
export const readContract = (network: Network, request: EvmCall): Promise<Hex> => call(network, request, false);

/** Estimates the gas a call would use. */
export async function estimateGas(network: Network, request: EvmCall): Promise<number> {
  return Number(BigInt(await call(network, request, true)));
}

import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { z } from "zod";
import type { Network } from "../chain/client";
import { longZeroAddress, readContract, type Hex } from "../chain/evm";
import { mirrorGet } from "../chain/mirror";
import { DEX } from "./dex";
import { LiveFacts } from "./facts";
import { KEY_POWERS, type KeyPower, type Snapshot } from "./types";

/**
 * Finds real tokens to write jobs about: lists tokens that have a SaucerSwap V1 pool against HBAR
 * and profiles each one with the same reader the desk's tools use. Read-only and free.
 */

const factoryAbi = parseAbi([
  "function allPairsLength() view returns (uint256)",
  "function allPairs(uint256 index) view returns (address)",
]);
const pairAbi = parseAbi(["function token0() view returns (address)", "function token1() view returns (address)"]);
const blocksSchema = z.object({ blocks: z.array(z.object({ number: z.number(), timestamp: z.object({ to: z.string() }) })).min(1) });

/** The latest block, as the moment to read every fact at. */
export async function latestSnapshot(network: Network): Promise<Snapshot> {
  const body = blocksSchema.parse(await mirrorGet(network, "/api/v1/blocks?limit=1&order=desc"));
  const block = body.blocks[0];
  if (block === undefined) throw new Error("the mirror node returned no block");
  return { block: block.number, timestamp: block.timestamp.to };
}

/** "0.0.N" for a long-zero EVM address, or null for a contract with its own address. */
function entityId(address: Hex): string | null {
  const value = BigInt(address);
  return value < 2n ** 64n ? `0.0.${value}` : null;
}

/**
 * Tokens paired with HBAR among `sample` V1 pools: spread evenly over the factory's list, or the
 * oldest ones (`oldest`), which on mainnet are the well-known tokens.
 */
export async function hbarPairedTokens(network: Network, sample: number, block: number, oldest = false): Promise<string[]> {
  const factory = longZeroAddress(DEX[network].v1Factory);
  // The oldest pairs were made against an older wrapped-HBAR token. They still tell us which tokens trade against HBAR.
  const wrapped = new Set([DEX[network].whbar, ...DEX[network].legacyWhbar].map((id) => longZeroAddress(id).toLowerCase()));
  const read = (to: Hex, data: Hex): Promise<Hex> => readContract(network, { to, data, block });
  const total = Number(decodeFunctionResult({ abi: factoryAbi, functionName: "allPairsLength", data: await read(factory, encodeFunctionData({ abi: factoryAbi, functionName: "allPairsLength" })) }));
  const count = Math.min(sample, total);
  const tokens = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const index = BigInt(oldest ? i : Math.floor((i * total) / count));
    const pair = decodeFunctionResult({ abi: factoryAbi, functionName: "allPairs", data: await read(factory, encodeFunctionData({ abi: factoryAbi, functionName: "allPairs", args: [index] })) });
    const token0 = decodeFunctionResult({ abi: pairAbi, functionName: "token0", data: await read(pair, encodeFunctionData({ abi: pairAbi, functionName: "token0" })) });
    const token1 = decodeFunctionResult({ abi: pairAbi, functionName: "token1", data: await read(pair, encodeFunctionData({ abi: pairAbi, functionName: "token1" })) });
    const other = wrapped.has(token0.toLowerCase()) ? token1 : wrapped.has(token1.toLowerCase()) ? token0 : null;
    const id = other === null ? null : entityId(other);
    if (id !== null) tokens.add(id);
  }
  return [...tokens];
}

export interface TokenProfile {
  readonly token: string;
  readonly symbol: string;
  readonly decimals: number;
  /** The powers over holders that exist. */
  readonly keys: readonly KeyPower[];
  readonly adminKey: boolean;
  /** The largest fractional fee in basis points; 0 if none. */
  readonly maxFractionalFeeBp: number;
  readonly fixedFees: number;
  readonly pool: string | null;
  readonly poolHbar: number;
  /** The largest holder other than the pool, in percent of supply; 0 if nobody holds 1%. */
  readonly topHolderPct: number;
  /** Tokens out for `probeHbar` HBAR on each venue. */
  readonly quoteV1: string | null;
  readonly quoteV2: string | null;
  /** Chainlink against the V1 pool at the scout's block, from `npm run scout:feeds`; absent or null if no feed covers the token. */
  readonly feed?: ScoutedFeed | null;
}

/** What `npm run scout:feeds` found for a token: its feed, and the V1 pool's gap from it (null without a pool). */
export interface ScoutedFeed {
  readonly pair: string;
  readonly gapBp: number | null;
  readonly ageSeconds: number;
}

/** One token's facts, or null if it is not a fungible token the desk can read. */
export async function profileToken(network: Network, snapshot: Snapshot, token: string, probeHbar: number): Promise<TokenProfile | null> {
  const facts = new LiveFacts(network, snapshot);
  const info = await facts.token(token);
  if (info === null || info.type !== "FUNGIBLE_COMMON") return null;
  const pool = await facts.pool(token);
  const holders = await facts.holders(token);
  const tinybars = BigInt(Math.round(probeHbar * 100_000_000));
  const [v1, v2] = [await facts.quote("v1", token, tinybars), await facts.quote("v2", token, tinybars)];
  const feeBps = info.custom_fees.fractional_fees.map((fee) => (fee.amount.numerator * 10_000) / fee.amount.denominator);
  return {
    token,
    symbol: info.symbol,
    decimals: info.decimals,
    keys: KEY_POWERS.filter((power) => info[`${power}_key`] !== null),
    adminKey: info.admin_key !== null,
    maxFractionalFeeBp: Math.max(0, ...feeBps),
    fixedFees: info.custom_fees.fixed_fees.length,
    pool: pool.pool,
    poolHbar: Number(BigInt(pool.hbarTinybars) / 100_000_000n),
    topHolderPct: holders.find((holder) => holder.account !== pool.pool)?.pct ?? 0,
    quoteV1: v1 === null ? null : String(v1),
    quoteV2: v2 === null ? null : String(v2),
  };
}

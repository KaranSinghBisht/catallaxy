import { ContractExecuteTransaction, ContractFunctionParameters, Hbar, Long, type Client } from "@hiero-ledger/sdk";
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { ChainError, type Network } from "../chain/client";
import { estimateGas, longZeroAddress, readContract, type Hex } from "../chain/evm";
import { DEX } from "./dex";

/**
 * Liquidity in SaucerSwap V1's HBAR pools from code: a pool's LP token and reserves, adding HBAR with
 * the matching amount of a token (`addLiquidityETH`) and taking a share out (`removeLiquidityETH`).
 * The calls are those of hedera-dev/hak-saucerswap-plugin (`src/tools/liquidity.ts`, read Sat Dec 5,
 * 2026); a pair's `lpToken()` names the HTS token that stands for a share (spike 08). The router needs
 * an allowance for the token to add it, and one for the LP token to take liquidity out.
 */

const factoryAbi = parseAbi(["function getPair(address a, address b) view returns (address)"]);
const pairAbi = parseAbi([
  "function lpToken() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112 r0, uint112 r1, uint32 t)",
]);
const routerAbi = parseAbi([
  "function addLiquidityETH(address token, uint256 amountTokenDesired, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity)",
  "function removeLiquidityETH(address token, uint256 liquidity, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) returns (uint256 amountToken, uint256 amountETH)",
]);

const ZERO = `0x${"0".repeat(40)}`;

/** The Hedera ID of a long-zero EVM address (shard and realm 0). */
export function entityIdOf(address: Hex): string {
  const raw = address.slice(2).toLowerCase();
  if (!/^0{24}[0-9a-f]{16}$/.test(raw)) throw new Error(`not a long-zero address: ${address}`);
  return `0.0.${BigInt(`0x${raw}`).toString()}`;
}

export interface LiquidityPool {
  readonly pair: Hex;
  /** The HTS token that stands for a share of the pool. */
  readonly lpToken: string;
  /** LP units in existence. */
  readonly lpSupply: bigint;
  readonly hbarTinybars: bigint;
  readonly tokenUnits: bigint;
}

/** The V1 pool of a token against HBAR, or null when there is none. */
export async function liquidityPool(network: Network, tokenId: string): Promise<LiquidityPool | null> {
  const dex = DEX[network];
  const whbar = longZeroAddress(dex.whbar);
  const pairData = await readContract(network, { to: longZeroAddress(dex.v1Factory), data: encodeFunctionData({ abi: factoryAbi, functionName: "getPair", args: [whbar, longZeroAddress(tokenId)] }) });
  const pair = decodeFunctionResult({ abi: factoryAbi, functionName: "getPair", data: pairData });
  if (pair.toLowerCase() === ZERO) return null;
  const call = (functionName: "lpToken" | "totalSupply" | "token0" | "getReserves"): Promise<Hex> => readContract(network, { to: pair, data: encodeFunctionData({ abi: pairAbi, functionName }) });
  const [lpData, supplyData, token0Data, reservesData] = await Promise.all([call("lpToken"), call("totalSupply"), call("token0"), call("getReserves")]);
  const lpToken = decodeFunctionResult({ abi: pairAbi, functionName: "lpToken", data: lpData });
  const lpSupply = decodeFunctionResult({ abi: pairAbi, functionName: "totalSupply", data: supplyData });
  const token0 = decodeFunctionResult({ abi: pairAbi, functionName: "token0", data: token0Data });
  const [r0, r1] = decodeFunctionResult({ abi: pairAbi, functionName: "getReserves", data: reservesData });
  const hbarFirst = token0.toLowerCase() === whbar.toLowerCase();
  return { pair, lpToken: entityIdOf(lpToken), lpSupply, hbarTinybars: hbarFirst ? r0 : r1, tokenUnits: hbarFirst ? r1 : r0 };
}

/** The token amount that matches `tinybars` at the pool's current ratio (the router's `quote`). */
export function matchingTokenUnits(pool: LiquidityPool, tinybars: bigint): bigint {
  if (pool.hbarTinybars === 0n) throw new ChainError("the pool holds no HBAR");
  return (tinybars * pool.tokenUnits) / pool.hbarTinybars;
}

/** The share of the pool that `lpUnits` stand for: what taking them out would return now. */
export function shareOf(pool: LiquidityPool, lpUnits: bigint): { tinybars: bigint; tokenUnits: bigint } {
  if (pool.lpSupply === 0n) return { tinybars: 0n, tokenUnits: 0n };
  return { tinybars: (lpUnits * pool.hbarTinybars) / pool.lpSupply, tokenUnits: (lpUnits * pool.tokenUnits) / pool.lpSupply };
}

export interface AddRequest {
  readonly network: Network;
  readonly tokenId: string;
  readonly tinybars: bigint;
  readonly tokenUnits: bigint;
  readonly minTinybars: bigint;
  readonly minTokenUnits: bigint;
  /** Who pays and receives the LP token: the client's operator, as an EVM address. */
  readonly provider: Hex;
  /** Unix seconds. */
  readonly deadline: number;
}

export interface RemoveRequest {
  readonly network: Network;
  readonly tokenId: string;
  readonly lpUnits: bigint;
  readonly minTinybars: bigint;
  readonly minTokenUnits: bigint;
  readonly provider: Hex;
  readonly deadline: number;
}

export interface AddResult {
  readonly transactionId: string;
  readonly tokenUnits: bigint;
  readonly tinybars: bigint;
  readonly lpUnits: bigint;
}

export interface RemoveResult {
  readonly transactionId: string;
  readonly tokenUnits: bigint;
  readonly tinybars: bigint;
}

const uint = (value: bigint): Long => Long.fromString(value.toString(), true);

function addData(request: AddRequest): Hex {
  const args = [longZeroAddress(request.tokenId), request.tokenUnits, request.minTokenUnits, request.minTinybars, request.provider, BigInt(request.deadline)] as const;
  return encodeFunctionData({ abi: routerAbi, functionName: "addLiquidityETH", args });
}

function removeData(request: RemoveRequest): Hex {
  const args = [longZeroAddress(request.tokenId), request.lpUnits, request.minTokenUnits, request.minTinybars, request.provider, BigInt(request.deadline)] as const;
  return encodeFunctionData({ abi: routerAbi, functionName: "removeLiquidityETH", args });
}

/** The gas a call needs, from the mirror node's estimate plus a margin; the allowance must already be in place. */
export async function liquidityGas(request: AddRequest | RemoveRequest): Promise<number> {
  const router = longZeroAddress(DEX[request.network].v1Router);
  const call = "lpUnits" in request ? { data: removeData(request) } : { data: addData(request), value: Number(request.tinybars) };
  return Math.ceil((await estimateGas(request.network, { to: router, from: request.provider, ...call })) * 1.1);
}

async function send(client: Client, transaction: ContractExecuteTransaction, outputs: number): Promise<{ transactionId: string; values: bigint[] }> {
  const response = await transaction.execute(client);
  const record = await response.getRecord(client);
  const result = record.contractFunctionResult;
  if (result === null) throw new ChainError("the router returned no result");
  const values = result.getResult(Array.from({ length: outputs }, () => "uint256")) as unknown as readonly { toString(): string }[];
  return { transactionId: response.transactionId.toString(), values: values.map((value) => BigInt(value.toString())) };
}

/** Adds HBAR and the matching token to the token's V1 pool. The client's operator is the provider. */
export async function addLiquidityHbar(client: Client, request: AddRequest, gas: number): Promise<AddResult> {
  const params = new ContractFunctionParameters()
    .addAddress(longZeroAddress(request.tokenId))
    .addUint256(uint(request.tokenUnits))
    .addUint256(uint(request.minTokenUnits))
    .addUint256(uint(request.minTinybars))
    .addAddress(request.provider)
    .addUint256(request.deadline);
  const transaction = new ContractExecuteTransaction()
    .setContractId(DEX[request.network].v1Router)
    .setGas(gas)
    .setPayableAmount(Hbar.fromTinybars(request.tinybars.toString()))
    .setFunction("addLiquidityETH", params);
  const { transactionId, values } = await send(client, transaction, 3);
  const [tokenUnits = 0n, tinybars = 0n, lpUnits = 0n] = values;
  return { transactionId, tokenUnits, tinybars, lpUnits };
}

/** Takes `lpUnits` of the provider's share out of the token's V1 pool, as HBAR and the token. */
export async function removeLiquidityHbar(client: Client, request: RemoveRequest, gas: number): Promise<RemoveResult> {
  const params = new ContractFunctionParameters()
    .addAddress(longZeroAddress(request.tokenId))
    .addUint256(uint(request.lpUnits))
    .addUint256(uint(request.minTokenUnits))
    .addUint256(uint(request.minTinybars))
    .addAddress(request.provider)
    .addUint256(request.deadline);
  const transaction = new ContractExecuteTransaction().setContractId(DEX[request.network].v1Router).setGas(gas).setFunction("removeLiquidityETH", params);
  const { transactionId, values } = await send(client, transaction, 2);
  const [tokenUnits = 0n, tinybars = 0n] = values;
  return { transactionId, tokenUnits, tinybars };
}

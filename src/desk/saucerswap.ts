import {
  AccountAllowanceApproveTransaction,
  ContractExecuteTransaction,
  ContractFunctionParameters,
  Hbar,
  Long,
  type AccountId,
  type Client,
} from "@hiero-ledger/sdk";
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { ChainError, type Network } from "../chain/client";
import { estimateGas, longZeroAddress, readContract, type Hex } from "../chain/evm";

/**
 * SaucerSwap V1 (a constant-product AMM in the Uniswap V2 mould) from code.
 * IDs: https://docs.saucerswap.finance/developers/contracts.md, re-read Fri Dec 4, 2026.
 * HBAR appears in a path as the WHBAR token. Amounts are in each token's smallest unit;
 * for HBAR that is the tinybar.
 */

export const SAUCERSWAP: Record<Network, { v1Router: string; whbar: string }> = {
  testnet: { v1Router: "0.0.19264", whbar: "0.0.15058" },
  mainnet: { v1Router: "0.0.3045981", whbar: "0.0.1456986" },
};

const routerAbi = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable returns (uint256[] amounts)",
  "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[] amounts)",
]);

const routerAddress = (network: Network): Hex => longZeroAddress(SAUCERSWAP[network].v1Router);

/** The path for HBAR → token or token → HBAR, as EVM addresses. */
export function hbarPath(network: Network, tokenId: string, direction: "buy" | "sell"): Hex[] {
  const whbar = longZeroAddress(SAUCERSWAP[network].whbar);
  const token = longZeroAddress(tokenId);
  return direction === "buy" ? [whbar, token] : [token, whbar];
}

/** A free quote: what `amountIn` of the path's first token buys of its last. */
export async function quoteV1(network: Network, amountIn: bigint, path: readonly Hex[]): Promise<bigint> {
  const data = encodeFunctionData({ abi: routerAbi, functionName: "getAmountsOut", args: [amountIn, [...path]] });
  const raw = await readContract(network, { to: routerAddress(network), data });
  const amounts = decodeFunctionResult({ abi: routerAbi, functionName: "getAmountsOut", data: raw });
  const out = amounts.at(-1);
  if (out === undefined) throw new ChainError("the router returned no quote");
  return out;
}

/** The smallest output that keeps slippage within `slippageBp` basis points of the quote. */
export function minimumOut(quote: bigint, slippageBp: number): bigint {
  if (!Number.isInteger(slippageBp) || slippageBp < 0 || slippageBp >= 10_000) throw new RangeError("bad slippage");
  return (quote * BigInt(10_000 - slippageBp)) / 10_000n;
}

export interface SwapRequest {
  readonly network: Network;
  readonly tokenId: string;
  /** Smallest units of what is sold: tinybars for a buy, token units for a sell. */
  readonly amountIn: bigint;
  readonly minOut: bigint;
  /** The trader's EVM address; it sends the input and receives the output. */
  readonly trader: Hex;
  /** Unix seconds. */
  readonly deadline: number;
}

export interface SwapResult {
  readonly transactionId: string;
  readonly amountOut: bigint;
  readonly gasUsed: number;
}

/** The SDK takes a 64-bit integer here; every amount this desk handles fits. */
const uint = (value: bigint): Long => Long.fromString(value.toString(), true);

function swapParameters(request: SwapRequest, direction: "buy" | "sell"): ContractFunctionParameters {
  const params = new ContractFunctionParameters();
  if (direction === "sell") params.addUint256(uint(request.amountIn));
  return params
    .addUint256(uint(request.minOut))
    .addAddressArray(hbarPath(request.network, request.tokenId, direction))
    .addAddress(request.trader)
    .addUint256(request.deadline);
}

/** Asks the mirror node how much gas the swap needs and adds a margin; Hedera bills at least 80% of the limit. */
export async function swapGas(request: SwapRequest, direction: "buy" | "sell"): Promise<number> {
  const path = hbarPath(request.network, request.tokenId, direction);
  const deadline = BigInt(request.deadline);
  const data =
    direction === "buy"
      ? encodeFunctionData({ abi: routerAbi, functionName: "swapExactETHForTokens", args: [request.minOut, path, request.trader, deadline] })
      : encodeFunctionData({ abi: routerAbi, functionName: "swapExactTokensForETH", args: [request.amountIn, request.minOut, path, request.trader, deadline] });
  const estimate = await estimateGas(request.network, {
    to: routerAddress(request.network),
    data,
    from: request.trader,
    ...(direction === "buy" ? { value: Number(request.amountIn) } : {}),
  });
  // The estimate already runs above real use (948k against 848k measured), so a small margin is enough.
  return Math.ceil(estimate * 1.1);
}

async function execute(client: Client, transaction: ContractExecuteTransaction): Promise<SwapResult> {
  const response = await transaction.execute(client);
  const record = await response.getRecord(client);
  const result = record.contractFunctionResult;
  if (result === null) throw new ChainError("the swap returned no result");
  const amounts = result.getResult(["uint256[]"])[0] as unknown as readonly { toString(): string }[];
  const last = amounts.at(-1);
  if (last === undefined) throw new ChainError("the swap returned no amounts");
  return {
    transactionId: response.transactionId.toString(),
    amountOut: BigInt(last.toString()),
    gasUsed: Number(result.gasUsed.toString()),
  };
}

/** Buys a token with HBAR. The client's operator is the trader: it pays the HBAR, the gas and the fee. */
export function buyWithHbar(client: Client, request: SwapRequest, gas: number): Promise<SwapResult> {
  const transaction = new ContractExecuteTransaction()
    .setContractId(SAUCERSWAP[request.network].v1Router)
    .setGas(gas)
    .setPayableAmount(Hbar.fromTinybars(request.amountIn.toString()))
    .setFunction("swapExactETHForTokens", swapParameters(request, "buy"));
  return execute(client, transaction);
}

/** Sells a token for HBAR. The router must already hold an allowance for at least `amountIn`. */
export function sellForHbar(client: Client, request: SwapRequest, gas: number): Promise<SwapResult> {
  const transaction = new ContractExecuteTransaction()
    .setContractId(SAUCERSWAP[request.network].v1Router)
    .setGas(gas)
    .setFunction("swapExactTokensForETH", swapParameters(request, "sell"));
  return execute(client, transaction);
}

/** Lets the router move up to `amount` of the owner's token. The client's operator must be the owner. */
export async function allowRouter(
  client: Client,
  network: Network,
  tokenId: string,
  owner: AccountId,
  amount: bigint,
): Promise<string> {
  const response = await new AccountAllowanceApproveTransaction()
    .approveTokenAllowance(tokenId, owner, SAUCERSWAP[network].v1Router, amount)
    .execute(client);
  await response.getReceipt(client);
  return response.transactionId.toString();
}

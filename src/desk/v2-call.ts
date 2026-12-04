import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, encodePacked, parseAbi } from "viem";
import { ChainError, type Network } from "../chain/client";
import { longZeroAddress, type Hex } from "../chain/evm";
import { DEX } from "./dex";

/**
 * The call that buys a token with HBAR on SaucerSwap V2 (concentrated liquidity, in the Uniswap V3
 * mould): multicall(exactInput, refundETH), as in
 * https://docs.saucerswap.finance/developers/v2/swap/swap-hbar-for-tokens.md (read Fri Dec 4, 2026).
 * The same bytes are sent for a real buy and simulated for a quote.
 */

const routerAbi = parseAbi([
  "struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function refundETH() payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);

export interface BuyV2Request {
  readonly network: Network;
  readonly tokenId: string;
  /** The pool's fee tier in hundredths of a basis point (3000 = 0.30%). */
  readonly fee: number;
  /** Tinybars to spend. */
  readonly amountIn: bigint;
  readonly minOut: bigint;
  /** The buyer's EVM address; it receives the token. */
  readonly trader: Hex;
  /** Unix seconds. */
  readonly deadline: number;
}

export function buyCallData(request: BuyV2Request): Hex {
  const whbar = longZeroAddress(DEX[request.network].whbar);
  const path = encodePacked(["address", "uint24", "address"], [whbar, request.fee, longZeroAddress(request.tokenId)]);
  const params = { path, recipient: request.trader, deadline: BigInt(request.deadline), amountIn: request.amountIn, amountOutMinimum: request.minOut };
  const swap = encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [params] });
  const refund = encodeFunctionData({ abi: routerAbi, functionName: "refundETH" });
  return encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [[swap, refund]] });
}

/** The tokens bought, from what the call returned. */
export function amountOutOf(returned: Hex): bigint {
  const first = decodeFunctionResult({ abi: routerAbi, functionName: "multicall", data: returned })[0];
  if (first === undefined) throw new ChainError("the swap returned no amounts");
  return decodeAbiParameters([{ type: "uint256" }], first)[0];
}

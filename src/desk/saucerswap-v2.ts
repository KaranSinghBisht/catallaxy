import { ContractExecuteTransaction, Hbar, type Client } from "@hiero-ledger/sdk";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, encodePacked, parseAbi } from "viem";
import { ChainError, type Network } from "../chain/client";
import { estimateGas, longZeroAddress, type Hex } from "../chain/evm";
import { DEX } from "./facts";
import type { SwapResult } from "./saucerswap";

/**
 * SaucerSwap V2 (concentrated liquidity, in the Uniswap V3 mould): buying a token with HBAR.
 * The call is multicall(exactInput, refundETH), as in
 * https://docs.saucerswap.finance/developers/v2/swap/swap-hbar-for-tokens.md (read Fri Dec 4, 2026).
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
  /** The buyer's EVM address; it sends the HBAR and receives the token. */
  readonly trader: Hex;
  /** Unix seconds. */
  readonly deadline: number;
}

function callData(request: BuyV2Request): Hex {
  const whbar = longZeroAddress(DEX[request.network].whbar);
  const path = encodePacked(["address", "uint24", "address"], [whbar, request.fee, longZeroAddress(request.tokenId)]);
  const params = { path, recipient: request.trader, deadline: BigInt(request.deadline), amountIn: request.amountIn, amountOutMinimum: request.minOut };
  const swap = encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [params] });
  const refund = encodeFunctionData({ abi: routerAbi, functionName: "refundETH" });
  return encodeFunctionData({ abi: routerAbi, functionName: "multicall", args: [[swap, refund]] });
}

const toBytes = (hex: Hex): Uint8Array => Uint8Array.from(Buffer.from(hex.slice(2), "hex"));
const toHex = (bytes: Uint8Array): Hex => `0x${Buffer.from(bytes).toString("hex")}`;

/** Gas for the buy, from the mirror node's estimate plus a margin. Throws if the buy would revert. */
export async function buyGasV2(request: BuyV2Request): Promise<number> {
  const estimate = await estimateGas(request.network, {
    to: longZeroAddress(DEX[request.network].v2Router),
    data: callData(request),
    from: request.trader,
    value: Number(request.amountIn),
  });
  return Math.ceil(estimate * 1.15);
}

/** Buys a token with HBAR on V2. The client's operator is the buyer: it pays the HBAR, the gas and the fee. */
export async function buyWithHbarV2(client: Client, request: BuyV2Request, gas: number): Promise<SwapResult> {
  const response = await new ContractExecuteTransaction()
    .setContractId(DEX[request.network].v2Router)
    .setGas(gas)
    .setPayableAmount(Hbar.fromTinybars(request.amountIn.toString()))
    .setFunctionParameters(toBytes(callData(request)))
    .execute(client);
  const record = await response.getRecord(client);
  const result = record.contractFunctionResult;
  if (result === null) throw new ChainError("the swap returned no result");
  const results = decodeFunctionResult({ abi: routerAbi, functionName: "multicall", data: toHex(result.bytes) });
  const first = results[0];
  if (first === undefined) throw new ChainError("the swap returned no amounts");
  const [amountOut] = decodeAbiParameters([{ type: "uint256" }], first);
  return { transactionId: response.transactionId.toString(), amountOut, gasUsed: Number(result.gasUsed.toString()) };
}

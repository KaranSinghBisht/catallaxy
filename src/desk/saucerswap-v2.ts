import { ContractExecuteTransaction, Hbar, type Client } from "@hiero-ledger/sdk";
import { ChainError } from "../chain/client";
import { estimateGas, longZeroAddress, type Hex } from "../chain/evm";
import { DEX } from "./dex";
import type { SwapResult } from "./saucerswap";
import { amountOutOf, buyCallData, type BuyV2Request } from "./v2-call";

/** Sending a SaucerSwap V2 buy from the desk's account. The call itself is built in v2-call.ts. */

export type { BuyV2Request } from "./v2-call";

const toBytes = (hex: Hex): Uint8Array => Uint8Array.from(Buffer.from(hex.slice(2), "hex"));
const toHex = (bytes: Uint8Array): Hex => `0x${Buffer.from(bytes).toString("hex")}`;

/** Gas for the buy, from the mirror node's estimate plus a margin. Throws if the buy would revert. */
export async function buyGasV2(request: BuyV2Request): Promise<number> {
  const estimate = await estimateGas(request.network, {
    to: longZeroAddress(DEX[request.network].v2Router),
    data: buyCallData(request),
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
    .setFunctionParameters(toBytes(buyCallData(request)))
    .execute(client);
  const record = await response.getRecord(client);
  const result = record.contractFunctionResult;
  if (result === null) throw new ChainError("the swap returned no result");
  const amountOut = amountOutOf(toHex(result.bytes));
  return { transactionId: response.transactionId.toString(), amountOut, gasUsed: Number(result.gasUsed.toString()) };
}

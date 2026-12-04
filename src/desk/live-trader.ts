import { PrecheckStatusError, ReceiptStatusError, type Client } from "@hiero-ledger/sdk";
import { ChainError, type Network } from "../chain/client";
import type { Hex } from "../chain/evm";
import type { LiveFacts } from "./facts";
import { buyWithHbar, swapGas } from "./saucerswap";
import { buyGasV2, buyWithHbarV2 } from "./saucerswap-v2";
import { TradeFailed, type Fill, type Trader } from "./trader";
import type { Venue } from "./types";

/** How long a swap stays valid after it is sent, in seconds. */
const DEADLINE_SECONDS = 120;

export interface LiveTraderDeps {
  readonly network: Network;
  /** A client whose operator is the desk account: it pays for its own trades. */
  readonly client: Client;
  /** The desk account's EVM address. */
  readonly trader: Hex;
  readonly facts: LiveFacts;
  /** Must be set by the person running a mainnet command; nothing in the code sets it. */
  readonly allowMainnet?: boolean;
}

/** Sends real swaps from the desk account. */
export class LiveTrader implements Trader {
  constructor(private readonly deps: LiveTraderDeps) {
    if (deps.network === "mainnet" && deps.allowMainnet !== true) {
      throw new Error("live trades on mainnet must be switched on by the person running the command");
    }
  }

  async buy(venue: Venue, tokenId: string, tinybars: bigint, minOut: bigint): Promise<Fill> {
    try {
      const result = venue === "v1" ? await this.buyV1(tokenId, tinybars, minOut) : await this.buyV2(tokenId, tinybars, minOut);
      return { tokensOut: result.amountOut, transactionId: result.transactionId };
    } catch (error) {
      // A revert, in the estimate or on the network, is the swap failing; anything else is ours to fix.
      if (error instanceof ReceiptStatusError || error instanceof PrecheckStatusError) {
        throw new TradeFailed(`the network answered ${error.status.toString()}`);
      }
      if (error instanceof ChainError) throw new TradeFailed("the swap would revert");
      throw error;
    }
  }

  private deadline(): number {
    return Math.floor(Date.now() / 1_000) + DEADLINE_SECONDS;
  }

  private async buyV1(tokenId: string, tinybars: bigint, minOut: bigint) {
    const { network, client, trader } = this.deps;
    const request = { network, tokenId, amountIn: tinybars, minOut, trader, deadline: this.deadline() };
    return buyWithHbar(client, request, await swapGas(request, "buy"));
  }

  private async buyV2(tokenId: string, tinybars: bigint, minOut: bigint) {
    const { network, client, trader, facts } = this.deps;
    const best = await facts.bestV2(tokenId, tinybars);
    if (best === null) throw new TradeFailed(`no pool for ${tokenId} on v2`);
    const request = { network, tokenId, fee: best.fee, amountIn: tinybars, minOut, trader, deadline: this.deadline() };
    return buyWithHbarV2(client, request, await buyGasV2(request));
  }
}

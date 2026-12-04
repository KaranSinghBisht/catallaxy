import { PrecheckStatusError, ReceiptStatusError, type AccountId, type Client } from "@hiero-ledger/sdk";
import { ChainError, type Network } from "../chain/client";
import type { Hex } from "../chain/evm";
import { addLiquidityHbar, liquidityGas, liquidityPool, type AddRequest } from "./liquidity";
import { planAddition, ProvideFailed, type PoolRatio, type Provider, type Provision } from "./provider";
import { allowRouter, minimumOut } from "./saucerswap";

/** How long an addition stays valid after it is sent, in seconds. */
const DEADLINE_SECONDS = 120;

export interface LiveProviderDeps {
  readonly network: Network;
  /** A client whose operator is the desk account: it pays for its own additions. */
  readonly client: Client;
  readonly owner: AccountId;
  /** The desk account's EVM address: it sends both sides and receives the LP token. */
  readonly provider: Hex;
  /** Must be set by the person running a mainnet command; nothing in the code sets it. */
  readonly allowMainnet?: boolean;
}

/** Adds real liquidity from the desk account (spike 08): an allowance for the router, then `addLiquidityETH`. */
export class LiveProvider implements Provider {
  constructor(private readonly deps: LiveProviderDeps) {
    if (deps.network === "mainnet" && deps.allowMainnet !== true) {
      throw new Error("live liquidity on mainnet must be switched on by the person running the command");
    }
  }

  async ratio(tokenId: string): Promise<PoolRatio | null> {
    const pool = await liquidityPool(this.deps.network, tokenId);
    return pool === null ? null : { hbarTinybars: pool.hbarTinybars, tokenUnits: pool.tokenUnits };
  }

  async add(tokenId: string, tinybars: bigint, tokenUnits: bigint, slippageBp: number): Promise<Provision> {
    const { network, client, owner, provider } = this.deps;
    const ratio = await this.ratio(tokenId);
    if (ratio === null) throw new ProvideFailed(`no V1 pool for ${tokenId}`);
    // The minimums are set from what the pool takes now, so only a price move before it lands can fail it.
    const plan = planAddition(ratio, tinybars, tokenUnits);
    try {
      await allowRouter(client, network, tokenId, owner, tokenUnits);
      const request: AddRequest = {
        network,
        tokenId,
        tinybars,
        tokenUnits,
        minTinybars: minimumOut(plan.tinybars, slippageBp),
        minTokenUnits: minimumOut(plan.tokenUnits, slippageBp),
        provider,
        deadline: Math.floor(Date.now() / 1_000) + DEADLINE_SECONDS,
      };
      const added = await addLiquidityHbar(client, request, await liquidityGas(request));
      return { tinybars: added.tinybars, tokenUnits: added.tokenUnits, lpUnits: added.lpUnits, transactionId: added.transactionId };
    } catch (error) {
      // A revert, in the estimate or on the network, is the addition failing; anything else is ours to fix.
      if (error instanceof ReceiptStatusError || error instanceof PrecheckStatusError) {
        throw new ProvideFailed(`the network answered ${error.status.toString()}`);
      }
      if (error instanceof ChainError) throw new ProvideFailed("the addition would revert");
      throw error;
    }
  }
}

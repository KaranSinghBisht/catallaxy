import type { FactSource } from "./facts";

/**
 * The desk's second way to use the client's money: adding a token and HBAR to the token's SaucerSwap V1
 * pool. As with the router's `addLiquidityETH`, the pool takes both sides at its current ratio: the
 * side that is short goes in whole, only what matches it is taken of the other, and the rest stays
 * with the desk. The slippage limit guards only against the price moving before the addition lands.
 */

export interface Provision {
  readonly tinybars: bigint;
  readonly tokenUnits: bigint;
  /** LP units received; `null` for a dry run, which mints nothing. */
  readonly lpUnits: bigint | null;
  /** `null` for a dry run. */
  readonly transactionId: string | null;
}

/** A V1 pool's reserves against HBAR. */
export interface PoolRatio {
  readonly hbarTinybars: bigint;
  readonly tokenUnits: bigint;
}

export interface Provider {
  /** The pool's reserves as an addition made now would meet them, or null if the token has no V1 pool. */
  ratio(tokenId: string): Promise<PoolRatio | null>;
  /** Adds up to `tinybars` and up to `tokenUnits` at the pool's ratio; it fails if the ratio moves more than `slippageBp` before it lands. */
  add(tokenId: string, tinybars: bigint, tokenUnits: bigint, slippageBp: number): Promise<Provision>;
}

/** An addition that was refused or reverted. `reason` is safe to show to a mind and to publish. */
export class ProvideFailed extends Error {
  override readonly name = "ProvideFailed";
  constructor(readonly reason: string) {
    super(reason);
  }
}

/**
 * What an addition takes at `ratio`, as the V1 router computes it: all the tokens and the HBAR that
 * matches them if that is no more than offered, otherwise all the HBAR and the tokens that match it.
 */
export function planAddition(ratio: PoolRatio, tinybars: bigint, tokenUnits: bigint): { tinybars: bigint; tokenUnits: bigint } {
  if (ratio.hbarTinybars <= 0n || ratio.tokenUnits <= 0n) throw new ProvideFailed("the pool is empty");
  if (tinybars <= 0n || tokenUnits <= 0n) throw new ProvideFailed("both sides must be above zero");
  const hbarForTokens = (tokenUnits * ratio.hbarTinybars) / ratio.tokenUnits;
  if (hbarForTokens <= tinybars) return { tinybars: hbarForTokens, tokenUnits };
  return { tinybars, tokenUnits: (tinybars * ratio.tokenUnits) / ratio.hbarTinybars };
}

/** For recorded jobs: adds at the snapshot's ratio and sends nothing. */
export class DryProvider implements Provider {
  constructor(private readonly facts: FactSource) {}

  async ratio(tokenId: string): Promise<PoolRatio | null> {
    const pool = await this.facts.pool(tokenId);
    return pool.pool === null ? null : { hbarTinybars: BigInt(pool.hbarTinybars), tokenUnits: BigInt(pool.tokenUnits) };
  }

  async add(tokenId: string, tinybars: bigint, tokenUnits: bigint): Promise<Provision> {
    const ratio = await this.ratio(tokenId);
    if (ratio === null) throw new ProvideFailed(`no V1 pool for ${tokenId}`);
    return { ...planAddition(ratio, tinybars, tokenUnits), lpUnits: null, transactionId: null };
  }
}

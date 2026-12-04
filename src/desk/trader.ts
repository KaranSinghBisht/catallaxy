import type { FactSource } from "./facts";
import type { Venue } from "./types";

/** The one thing the desk can do with the client's money in layer 1: buy a token with HBAR. */

export interface Fill {
  readonly tokensOut: bigint;
  /** `null` for a dry run. */
  readonly transactionId: string | null;
}

export interface Trader {
  buy(venue: Venue, tokenId: string, tinybars: bigint, minOut: bigint): Promise<Fill>;
}

/** A trade that was refused or reverted. `reason` is safe to show to a mind and to publish. */
export class TradeFailed extends Error {
  override readonly name = "TradeFailed";
  constructor(readonly reason: string) {
    super(reason);
  }
}

/** For recorded jobs: fills at the snapshot's quote and sends nothing. */
export class DryTrader implements Trader {
  constructor(private readonly facts: FactSource) {}

  async buy(venue: Venue, tokenId: string, tinybars: bigint, minOut: bigint): Promise<Fill> {
    const quote = await this.facts.quote(venue, tokenId, tinybars);
    if (quote === null) throw new TradeFailed(`no pool for ${tokenId} on ${venue}`);
    if (quote < minOut) throw new TradeFailed("the output would be below min_tokens_out");
    return { tokensOut: quote, transactionId: null };
  }
}

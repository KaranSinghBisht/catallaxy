import type { ChainPort, Topic } from "../engine/ports";
import { MAX_LEGS, transferTotal, type Transfer } from "../engine/settlement";
import { HOUSE, type AccountKey, type Mind, type MindId } from "../engine/types";

/**
 * An in-memory chain with Hedera's rules that matter to the engine: a balance can never go below
 * zero, a transfer holds at most 10 balance changes and must sum to zero, a deleted account's
 * balance is swept, and a topic message holds at most 1,024 bytes.
 *
 * Tests compare its balances with the engine's ledger after every job.
 */

export const MAX_MESSAGE_BYTES = 1_024;

export class FakeChainError extends Error {
  override readonly name = "FakeChainError";
}

export class FakeChain implements ChainPort {
  readonly balances = new Map<AccountKey, number>();
  readonly closed: MindId[] = [];
  readonly transfers: { memo: string; legs: Transfer }[] = [];
  readonly messages: Record<Topic, Readonly<Record<string, unknown>>[]> = { jobs: [], steps: [], lineage: [] };

  constructor(houseFloat: number) {
    this.balances.set(HOUSE, houseFloat);
  }

  balanceOf(account: AccountKey): number {
    const balance = this.balances.get(account);
    if (balance === undefined) throw new FakeChainError(`no such account: ${account}`);
    return balance;
  }

  accountOf(mind: MindId): string {
    this.balanceOf(mind);
    return `fake.${mind}`;
  }

  async openAccount(mind: Mind, amount: number): Promise<void> {
    if (this.balances.has(mind.id)) throw new FakeChainError(`account exists: ${mind.id}`);
    const house = this.balanceOf(HOUSE);
    if (amount < 0 || amount > house) throw new FakeChainError(`the house cannot fund ${mind.id}`);
    this.balances.set(HOUSE, house - amount);
    this.balances.set(mind.id, amount);
  }

  async closeAccount(mind: MindId): Promise<void> {
    const balance = this.balanceOf(mind);
    this.balances.delete(mind);
    this.balances.set(HOUSE, this.balanceOf(HOUSE) + balance);
    this.closed.push(mind);
  }

  async settle(memo: string, transfers: readonly Transfer[]): Promise<readonly string[]> {
    const ids: string[] = [];
    for (const legs of transfers) {
      this.check(legs);
      for (const leg of legs) this.balances.set(leg.account, this.balanceOf(leg.account) + leg.amount);
      this.transfers.push({ memo, legs });
      ids.push(`fake-tx-${this.transfers.length}`);
    }
    return ids;
  }

  async publish(topic: Topic, message: Readonly<Record<string, unknown>>): Promise<void> {
    const bytes = Buffer.byteLength(JSON.stringify(message), "utf8");
    if (bytes > MAX_MESSAGE_BYTES) throw new FakeChainError(`a ${topic} message is ${bytes} bytes`);
    this.messages[topic].push(message);
  }

  private check(legs: Transfer): void {
    if (legs.length > MAX_LEGS) throw new FakeChainError(`a transfer has ${legs.length} balance changes`);
    if (transferTotal(legs) !== 0) throw new FakeChainError("a transfer does not sum to zero");
    for (const leg of legs) {
      if (this.balanceOf(leg.account) + leg.amount < 0) {
        throw new FakeChainError(`${leg.account} cannot pay ${-leg.amount}`);
      }
    }
  }
}

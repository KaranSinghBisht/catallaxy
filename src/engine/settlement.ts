import { balanceOf, hasAccount } from "./ledger";
import { HOUSE, type AccountKey, type Ledger, type MindId } from "./types";

/**
 * Turning ledger changes into on-chain transfers.
 *
 * Inside a job the minds pay each other step by step in the ledger. On-chain, an accepted job is
 * settled once, as each mind's net change against the house. A void job settles nothing, which is
 * how "restore everyone to before the job" is reproduced with transfers that cannot be undone.
 */

export interface Leg {
  readonly account: AccountKey;
  /** Tinybars; negative means the account pays. */
  readonly amount: number;
}

/** One on-chain transfer: its legs sum to zero. */
export type Transfer = readonly Leg[];

/** A Hedera transfer holds at most 10 balance changes. */
export const MAX_LEGS = 10;

/** Each listed mind's net change between two ledgers; zero changes are left out. */
export function netLegs(before: Ledger, after: Ledger, minds: readonly MindId[]): Leg[] {
  const legs: Leg[] = [];
  for (const account of minds) {
    if (!hasAccount(before, account) || !hasAccount(after, account)) continue;
    const amount = balanceOf(after, account) - balanceOf(before, account);
    if (amount !== 0) legs.push({ account, amount });
  }
  return legs;
}

/**
 * Groups the minds' legs into transfers of at most `maxLegs` balance changes, each balanced by a
 * leg for the house.
 */
export function toTransfers(mindLegs: readonly Leg[], maxLegs: number = MAX_LEGS): Transfer[] {
  if (maxLegs < 2) throw new RangeError("a transfer needs room for at least two legs");
  const transfers: Transfer[] = [];
  for (let start = 0; start < mindLegs.length; start += maxLegs - 1) {
    const group = mindLegs.slice(start, start + maxLegs - 1);
    const houseAmount = 0 - group.reduce((sum, leg) => sum + leg.amount, 0);
    transfers.push(houseAmount === 0 ? group : [...group, { account: HOUSE, amount: houseAmount }]);
  }
  return transfers;
}

export function transferTotal(transfer: Transfer): number {
  return transfer.reduce((sum, leg) => sum + leg.amount, 0);
}

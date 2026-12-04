import { assertTinybars } from "./money";
import { HOUSE, type AccountKey, type Ledger } from "./types";

/**
 * The in-memory ledger: the authority on wealth while a job runs. Wealth may go below zero here
 * (that is how bankruptcy is detected); on-chain balances cannot, which is why settlement happens
 * once, after the credit check.
 */

export class LedgerError extends Error {
  override readonly name = "LedgerError";
}

export function newLedger(houseBalance = 0): Ledger {
  return { [HOUSE]: assertTinybars(houseBalance, "house balance") };
}

export function hasAccount(ledger: Ledger, account: AccountKey): boolean {
  return Object.hasOwn(ledger, account);
}

export function balanceOf(ledger: Ledger, account: AccountKey): number {
  const balance = ledger[account];
  if (balance === undefined) throw new LedgerError(`unknown account: ${account}`);
  return balance;
}

/** Adds `amount` (which may be negative) to one account. */
export function credit(ledger: Ledger, account: AccountKey, amount: number): Ledger {
  assertTinybars(amount);
  return { ...ledger, [account]: balanceOf(ledger, account) + amount };
}

export function transfer(ledger: Ledger, from: AccountKey, to: AccountKey, amount: number): Ledger {
  assertTinybars(amount);
  if (amount < 0) throw new LedgerError(`cannot transfer a negative amount: ${amount}`);
  if (from === to) {
    balanceOf(ledger, from);
    return ledger;
  }
  return credit(credit(ledger, from, -amount), to, amount);
}

/** Adds several changes at once. The changes must sum to zero. */
export function applyDeltas(ledger: Ledger, deltas: Readonly<Record<AccountKey, number>>): Ledger {
  const sum = Object.values(deltas).reduce((a, b) => a + b, 0);
  if (sum !== 0) throw new LedgerError(`balance changes must sum to zero, got ${sum}`);
  let next = ledger;
  for (const [account, amount] of Object.entries(deltas)) next = credit(next, account, amount);
  return next;
}

/** A new account, funded by the house. */
export function openAccount(ledger: Ledger, account: AccountKey, amount: number): Ledger {
  if (hasAccount(ledger, account)) throw new LedgerError(`account already exists: ${account}`);
  assertTinybars(amount);
  if (amount < 0) throw new LedgerError(`cannot open an account with ${amount}`);
  return { ...ledger, [HOUSE]: balanceOf(ledger, HOUSE) - amount, [account]: amount };
}

/**
 * Removes an account. Whatever it holds goes to the house; if it is below zero the house absorbs
 * the shortfall, because an on-chain account can never pay more than it has.
 */
export function closeAccount(ledger: Ledger, account: AccountKey): Ledger {
  if (account === HOUSE) throw new LedgerError("the house cannot be closed");
  const balance = balanceOf(ledger, account);
  const { [account]: _closed, ...rest } = ledger;
  return { ...rest, [HOUSE]: balanceOf(ledger, HOUSE) + balance };
}

/**
 * The ledger as the chain holds it when a settlement left some accounts out: those accounts keep
 * their earlier balance and the house carries the difference, until their accounts are swept.
 */
export function asOnChain(ledger: Ledger, leftOut: readonly AccountKey[], earlier: Ledger): Ledger {
  let next = ledger;
  for (const account of leftOut) {
    const change = balanceOf(ledger, account) - balanceOf(earlier, account);
    next = credit(credit(next, account, -change), HOUSE, change);
  }
  return next;
}

export function totalMoney(ledger: Ledger): number {
  return Object.values(ledger).reduce((a, b) => a + b, 0);
}

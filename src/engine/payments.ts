import { transfer } from "./ledger";
import { HOUSE, type AccountKey, type Ledger, type MindId } from "./types";

/**
 * The bucket brigade: the winner of a step pays its bid to the winner of the step before it, and
 * to the house on the first step. A mind that wins twice in a row pays itself, which changes
 * nothing.
 */
export function payBid(
  ledger: Ledger,
  winner: MindId,
  previousWinner: MindId | null,
  amount: number,
): { ledger: Ledger; paidTo: AccountKey } {
  const paidTo = previousWinner ?? HOUSE;
  return { ledger: transfer(ledger, winner, paidTo, amount), paidTo };
}

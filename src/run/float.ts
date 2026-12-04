import { AccountId, PrivateKey } from "@hiero-ledger/sdk";
import { transferHbar } from "../chain/accounts";
import { newClient } from "../chain/client";
import { mirrorBalance } from "../chain/mirror";
import type { Desk, House } from "../chain/setup";
import type { DeskJob } from "../desk/types";
import { formatHbar, hbar } from "../engine/money";
import type { HederaEnv } from "./env";

/**
 * Before a testnet run: makes sure the desk can pay for every live trade and the house for births,
 * rewards and fees. A swap that fails because the desk ran dry would be scored against the minds,
 * which is the builder's fault and not theirs. Test HBAR only: on mainnet the builder funds the
 * accounts by hand.
 */

/** A swap's network fee on testnet has been about 1.5 HBAR. */
const SWAP_COST = hbar(2);
const HOUSE_FLOOR = hbar(60);
const HOUSE_TARGET = hbar(200);

/**
 * Births, rewards and fees cost the house about 2.8 test HBAR a training job in run-1 (264.9 HBAR at
 * the start, 95.5 at the end, 60 jobs), so the house must hold that much for the jobs left.
 */
const HOUSE_PER_JOB = hbar(3);

/** What the house must hold before playing `jobCount` training jobs, in tinybars. */
export const houseNeed = (jobCount: number): number => Math.max(HOUSE_FLOOR, jobCount * HOUSE_PER_JOB);

/**
 * A guarded move's schedule and its cancel cost the desk about 0.24 HBAR on testnet (spike 07). The
 * move itself is the client's money and waits for the client, so the desk never needs its size.
 */
const SCHEDULE_COST = hbar(1);

/**
 * Providing liquidity (family G) spends `tradeHbar` on the swap and as much again into the pool. Its
 * allowance and addition cost about 1.07 and 1.73 HBAR in fees on testnet (spike 08).
 */
const PROVIDE_COST = hbar(3);

/** What the desk must hold to trade every live job once, fees included, in tinybars. */
export function deskNeed(jobs: readonly DeskJob[]): number {
  const cost = (job: DeskJob): number => {
    if (job.family === "F") return SCHEDULE_COST;
    if (job.family === "G") return 2 * hbar(job.tradeHbar) + SWAP_COST + PROVIDE_COST;
    return hbar(job.tradeHbar) + SWAP_COST;
  };
  return jobs.filter((job) => job.snapshot === null).reduce((sum, job) => sum + cost(job), 0);
}

/**
 * What each account is short of, given what it holds, before `jobCount` training jobs. The house also
 * has to hold what it passes on to the desk; when it is short it is filled to the larger of its
 * usual target and what the jobs need.
 */
export function shortfalls(held: { house: number; desk: number }, need: number, jobCount = 0): { toHouse: number; toDesk: number } {
  const toDesk = Math.max(0, need - held.desk);
  const floor = houseNeed(jobCount) + toDesk;
  const toHouse = held.house >= floor ? 0 : Math.max(HOUSE_TARGET + toDesk, floor) - held.house;
  return { toHouse, toDesk };
}

export async function ensureFloat(env: HederaEnv, accounts: { house: House; desk: Desk }, jobs: readonly DeskJob[], liveTrades: boolean): Promise<string[]> {
  const network = env.HEDERA_NETWORK;
  if (network !== "testnet") throw new Error("the float is topped up on testnet only");
  const { house, desk } = accounts;
  const held = {
    house: (await mirrorBalance(network, house.id.toString())) ?? 0,
    desk: (await mirrorBalance(network, desk.id.toString())) ?? 0,
  };
  const need = liveTrades ? deskNeed(jobs) : 0;
  const { toHouse, toDesk } = shortfalls(held, need, liveTrades ? jobs.length : 0);
  const lines = [`Float: the house holds ${formatHbar(held.house)}, the desk ${formatHbar(held.desk)}; the live trades need ${formatHbar(need)}.`];
  if (toHouse > 0) {
    const funder = newClient(network, env.HEDERA_OPERATOR_ID, PrivateKey.fromStringECDSA(env.HEDERA_OPERATOR_KEY));
    try {
      const legs = [{ accountId: AccountId.fromString(env.HEDERA_OPERATOR_ID), amount: -toHouse }, { accountId: house.id, amount: toHouse }];
      const sent = await transferHbar(funder, legs, [], "catallaxy float: house");
      lines.push(`Float: the funding account sent the house ${formatHbar(toHouse)} (${sent.transactionId}).`);
    } finally {
      funder.close();
    }
  }
  if (toDesk > 0) {
    const sent = await transferHbar(house.client, [{ accountId: house.id, amount: -toDesk }, { accountId: desk.id, amount: toDesk }], [], "catallaxy float: desk");
    lines.push(`Float: the house sent the desk ${formatHbar(toDesk)} (${sent.transactionId}).`);
  }
  return lines;
}

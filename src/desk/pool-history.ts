import type { Network } from "../chain/client";
import { LiveFacts, type PoolFacts } from "./facts";
import type { Snapshot } from "./types";
import { blockAt, isoSecond, secondsOf } from "./when";

/**
 * A token's SaucerSwap V1 pool at a scout's block and at a few earlier moments, so position reviews
 * (family D) can be drafted offline. Every moment is a whole minute, so a brief can state it exactly,
 * and the block read is the one the history tool and the checker read for that moment.
 */

/** How many days before the scout's block a position may have been bought; inside the history tool's 60. */
export const PAST_DAYS: readonly number[] = [4, 9, 16, 27];

export interface PastTime {
  /** The purchase time as a brief states it: ISO 8601, UTC, a whole minute. */
  readonly since: string;
  readonly at: Snapshot;
}

export interface PoolHistory {
  readonly now: PoolFacts;
  /** One pool per moment, in the order of the file's `times`. */
  readonly past: readonly PoolFacts[];
}

export async function pastTimes(network: Network, snapshot: Snapshot, days: readonly number[] = PAST_DAYS): Promise<PastTime[]> {
  const now = secondsOf(snapshot.timestamp);
  if (now === null) throw new Error(`the snapshot's timestamp ${snapshot.timestamp} is not a Hedera timestamp`);
  const times: PastTime[] = [];
  for (const day of days) {
    const seconds = Math.floor((now - day * 86_400) / 60) * 60;
    times.push({ since: isoSecond(seconds), at: await blockAt(network, seconds) });
  }
  return times;
}

export async function poolHistory(network: Network, snapshot: Snapshot, times: readonly PastTime[], token: string): Promise<PoolHistory> {
  const reads = [snapshot, ...times.map((time) => time.at)].map((at) => new LiveFacts(network, at).pool(token));
  const [now, ...past] = await Promise.all(reads);
  if (now === undefined) throw new Error("no pool was read");
  return { now, past };
}

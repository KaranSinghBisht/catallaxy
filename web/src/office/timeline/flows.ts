import { FOUNDER_WEALTH } from "./compile";
import type { JobTimeline, MindId, Party, Payout, Seconds } from "./types";

/**
 * Every coin that moves in a job, when it leaves and lands, and what it changes. Together they take each
 * mind from its wealth before the job to its wealth after it, exactly as the records settle it:
 * - each step, the winner pays its bid to the previous winner (the house at step 1);
 * - at settlement, each mind's share of the client's reward lands (or is paid back when the score was under
 *   one half): its settled amount, less the bids it received, plus the bids it paid;
 * - a void job undoes every bid instead;
 * - rent goes from each mind to the house; a newborn's first 0.5 HBAR comes from the house.
 * A mind born to refill a role after a death in the job is born before the rent is charged and pays it
 * (src/engine/economy.ts): its rent leaves once its first coin has landed.
 */

export interface CoinPlan {
  readonly id: string;
  readonly from: Party;
  readonly to: Party;
  /** Always positive; the direction is from → to. */
  readonly amount: number;
  readonly start: Seconds;
  readonly end: Seconds;
  readonly transaction: string | null;
  /** The wealth changes once it lands. */
  readonly lands: readonly Payout[];
}

const STEP_COIN = { delay: 0.25, flight: 0.9 };
const REWARD_COIN = { delay: 0.15, stagger: 0.1, flight: 1.3 };
const ROLLBACK_COIN = { delay: 0.15, stagger: 0.08, flight: 1.1 };
const RENT_COIN = { delay: 0.1, stagger: 0.03, flight: 0.9 };
const BIRTH_COIN = { delay: 0.8, flight: 1.0 };

function coin(id: string, from: Party, to: Party, amount: number, start: Seconds, flight: Seconds, transaction: string | null): CoinPlan {
  const lands: Payout[] = [];
  if (from !== "house" && from !== "client") lands.push({ mind: from, amount: -amount });
  if (to !== "house" && to !== "client") lands.push({ mind: to, amount });
  return { id, from, to, amount, start, end: start + flight, transaction, lands };
}

/** Each mind's share of the reward: settled net, less bids received, plus bids paid. Empty for a void job. */
export function rewards(job: JobTimeline): ReadonlyMap<MindId, number> {
  const out = new Map<MindId, number>();
  if (job.void) return out;
  for (const { mind, amount } of job.payouts) out.set(mind, amount);
  for (const step of job.steps) {
    out.set(step.winner, (out.get(step.winner) ?? 0) + step.amount);
    if (step.paidTo !== "house") out.set(step.paidTo, (out.get(step.paidTo) ?? 0) - step.amount);
  }
  for (const [mind, amount] of out) if (amount === 0) out.delete(mind);
  return out;
}

function stepCoins(job: JobTimeline): CoinPlan[] {
  return job.steps
    .filter((step) => step.amount > 0 && step.winner !== step.paidTo)
    .map((step) => {
      // A bid is netted into the winner's settlement leg, so that leg's transfer is the one that carried it.
      const tx = job.void ? null : (job.txOf?.settle[step.winner] ?? null);
      return coin(`${job.id}:bid:${step.step}`, step.winner, step.paidTo, step.amount, step.phases.act + STEP_COIN.delay, STEP_COIN.flight, tx);
    });
}

function settleCoins(job: JobTimeline): CoinPlan[] {
  const base = job.phases.settle + REWARD_COIN.delay;
  if (job.void) {
    return stepCoins(job).reverse().map((paid, position) =>
      coin(`${job.id}:undo:${paid.id}`, paid.to, paid.from, paid.amount, job.phases.settle + ROLLBACK_COIN.delay + position * ROLLBACK_COIN.stagger, ROLLBACK_COIN.flight, null));
  }
  return [...rewards(job)].map(([mind, amount], position) => {
    const start = base + position * REWARD_COIN.stagger;
    const tx = job.txOf?.settle[mind] ?? null;
    return amount > 0
      ? coin(`${job.id}:reward:${mind}`, "client", mind, amount, start, REWARD_COIN.flight, tx)
      : coin(`${job.id}:reward:${mind}`, mind, "client", -amount, start, REWARD_COIN.flight, tx);
  });
}

const BIRTH_LANDS = BIRTH_COIN.delay + BIRTH_COIN.flight;

function rentCoins(job: JobTimeline): CoinPlan[] {
  const newborn = new Set(job.births.map((birth) => birth.mind));
  return job.rent.map(({ mind, amount }, position) => {
    const start = newborn.has(mind)
      ? job.phases.lifecycle + BIRTH_LANDS + RENT_COIN.delay
      : job.phases.rent + RENT_COIN.delay + position * RENT_COIN.stagger;
    const tx = job.txOf?.rent[mind] ?? null;
    return amount < 0
      ? coin(`${job.id}:rent:${mind}`, mind, "house", -amount, start, RENT_COIN.flight, tx)
      : coin(`${job.id}:rent:${mind}`, "house", mind, amount, start, RENT_COIN.flight, tx);
  });
}

/** A newborn's first wealth: its wealth after the job, less the rent it paid in it. */
function birthCoins(job: JobTimeline): CoinPlan[] {
  const rentPaid = new Map(job.rent.map(({ mind, amount }) => [mind, amount]));
  return job.births.map(({ mind }) => {
    const after = job.wealthAfter[mind];
    const first = after === undefined ? FOUNDER_WEALTH : after - (rentPaid.get(mind) ?? 0);
    return coin(`${job.id}:born:${mind}`, "house", mind, first, job.phases.lifecycle + BIRTH_COIN.delay, BIRTH_COIN.flight, null);
  });
}

/** Every coin of the job, in the order they leave. */
export function jobCoins(job: JobTimeline): readonly CoinPlan[] {
  return [...stepCoins(job), ...settleCoins(job), ...rentCoins(job), ...birthCoins(job)].sort((a, b) => a.start - b.start);
}

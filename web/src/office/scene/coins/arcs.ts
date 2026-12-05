import type { Vec3 } from "../layout";

/**
 * Coin arithmetic for the floor, pure: the arc a coin flies along, how many coins draw one payment, and how
 * tall a mind's stack is for its wealth. Amounts are tinybars.
 */

/** Founders start with a stack this many coins tall, whatever the run's starting wealth. */
export const FOUNDER_STACK = 8;
export const MAX_STACK = 18;
/** The tinybars one stacked coin stands for when a run doesn't say what founders start with. */
const DEFAULT_UNIT = 6_250_000;
/** How far behind each other the coins of one payment fly, as a share of the flight. */
export const COIN_TRAIL = 0.07;

/** The tinybars one coin in a stack stands for: a founder's starting wealth spread over FOUNDER_STACK coins. */
export function coinUnit(startingWealth: Readonly<Record<string, number>>): number {
  const values = Object.values(startingWealth).filter((value) => Number.isFinite(value) && value > 0);
  return values.length === 0 ? DEFAULT_UNIT : Math.max(...values) / FOUNDER_STACK;
}

/** How many coins a mind with this wealth has on its desk: at least one while it has anything. */
export function stackHeight(wealth: number, unit: number): number {
  if (!(wealth > 0) || !(unit > 0)) return 0;
  return Math.min(MAX_STACK, Math.max(1, Math.round(wealth / unit)));
}

/** How many coins draw one payment in flight: a bigger payment is a longer stream. */
export function streamLength(amount: number, unit: number): number {
  if (!(amount > 0) || !(unit > 0)) return 1;
  return Math.min(4, Math.max(1, Math.round(amount / unit)));
}

/** Eases a coin's flight: it speeds up leaving and slows to land. */
export function flightEase(progress: number): number {
  const p = Math.min(Math.max(progress, 0), 1);
  return p * p * (3 - 2 * p);
}

/** A point on the arc from `from` to `to`: a parabola whose peak grows with the distance. */
export function arcPoint(from: Vec3, to: Vec3, progress: number): Vec3 {
  const p = flightEase(progress);
  const span = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const peak = 1.1 + 0.16 * span;
  const lift = 4 * peak * p * (1 - p);
  return [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p + lift, from[2] + (to[2] - from[2]) * p];
}

/** Coin `index` of a stream trails the head of the payment; null once it is still waiting to leave. */
export function trailProgress(progress: number, index: number): number | null {
  const p = progress - index * COIN_TRAIL;
  return p < 0 ? null : Math.min(p, 1);
}

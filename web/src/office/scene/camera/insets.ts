import type { Insets } from "../../safeArea";

/**
 * Moves the insets the camera uses towards the panels' insets: most of the way in about 0.4 s, snapping the
 * last fraction of a pixel so the view settles exactly. A `dt` of Infinity jumps straight there.
 */

const RATE = 10;

function towards(from: number, to: number, k: number): number {
  const next = from + (to - from) * k;
  return Math.abs(to - next) < 0.5 ? to : next;
}

export function easeInsets(from: Insets, to: Insets, dt: number): Insets {
  if (from.top === to.top && from.right === to.right && from.bottom === to.bottom && from.left === to.left) return from;
  const k = dt === Infinity ? 1 : 1 - Math.exp(-RATE * Math.max(dt, 0));
  return { top: towards(from.top, to.top, k), right: towards(from.right, to.right, k), bottom: towards(from.bottom, to.bottom, k), left: towards(from.left, to.left, k) };
}

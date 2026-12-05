import { DESK, ROOM, type DeskSlot, type Layout, type Vec3 } from "../layout";

/**
 * The way between the lift and a desk, for minds arriving and leaving. It runs along open floor only: out of
 * the lift, along the corridor in front of the board, down the aisle beside the pit, along the aisle behind
 * the mind's row, and into its chair, in small hops. Pure, so a mind is always in the same place at the same
 * point of its walk.
 */

export interface Route {
  readonly points: readonly Vec3[];
  /** Length of each leg, and of the whole route. */
  readonly legs: readonly number[];
  readonly length: number;
  /** Hops are sized so the last one lands exactly in the chair. */
  readonly hops: number;
}

export interface RoutePoint {
  readonly position: Vec3;
  /** Which way the mind faces while walking: radians about the vertical, 0 facing +z. */
  readonly heading: number;
}

/** The corridor between the board's open floor and the first rows of desks. */
export const CORRIDOR_Z = -3.5;
const HOP_LENGTH = 0.85;
const HOP_HEIGHT = 0.2;
const AISLE_MARGIN = 0.42;
/** The aisle behind a row runs between its chairs and the desks of the row behind it. */
const ROW_AISLE = 0.78;

/** The aisle beside the pit that is nearer to the seat, kept inside the room. */
function sideAisle(layout: Layout, slot: DeskSlot): number {
  const xs = layout.byPit[slot.pit].map((other) => other.seat[0]);
  const left = Math.min(...xs) - DESK.width / 2 - AISLE_MARGIN;
  const right = Math.max(...xs) + DESK.width / 2 + AISLE_MARGIN;
  if (right > ROOM.maxX - 0.4) return left;
  return Math.abs(slot.seat[0] - left) <= Math.abs(slot.seat[0] - right) ? left : right;
}

const distance = (a: Vec3, b: Vec3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);

/** The route from inside the lift to the chair at `slot`. */
export function routeTo(layout: Layout, slot: DeskSlot): Route {
  const { door, front } = layout.anchors.lift;
  const [seatX, , seatZ] = slot.seat;
  const aisleX = sideAisle(layout, slot);
  const rowZ = seatZ - ROW_AISLE;
  const points: Vec3[] = [door, front, [front[0], 0, CORRIDOR_Z], [aisleX, 0, CORRIDOR_Z], [aisleX, 0, rowZ], [seatX, 0, rowZ], [seatX, 0, seatZ]];
  const legs = points.slice(1).map((point, index) => distance(points[index] ?? point, point));
  const length = legs.reduce((sum, leg) => sum + leg, 0);
  return { points, legs, length, hops: Math.max(1, Math.round(length / HOP_LENGTH)) };
}

/** Where a mind is on its route: `travel` 0 is inside the lift, 1 is in its chair. */
export function pointOnRoute(route: Route, travel: number): RoutePoint {
  const k = Number.isFinite(travel) ? Math.min(Math.max(travel, 0), 1) : 1;
  let remaining = k * route.length;
  for (let index = 0; index < route.legs.length; index++) {
    const leg = route.legs[index] ?? 0;
    const from = route.points[index];
    const to = route.points[index + 1];
    if (from === undefined || to === undefined) break;
    if (remaining <= leg || index === route.legs.length - 1) {
      const f = leg > 0 ? Math.min(remaining / leg, 1) : 1;
      const hop = HOP_HEIGHT * Math.abs(Math.sin(Math.PI * k * route.hops));
      const position: Vec3 = [from[0] + (to[0] - from[0]) * f, hop, from[2] + (to[2] - from[2]) * f];
      const heading = leg > 0 ? Math.atan2(to[0] - from[0], to[2] - from[2]) : 0;
      return { position, heading };
    }
    remaining -= leg;
  }
  const last = route.points.at(-1) ?? [0, 0, 0];
  return { position: last, heading: 0 };
}

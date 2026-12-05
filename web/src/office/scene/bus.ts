import { createContext, useContext } from "react";
import type { FloorState, MindNow } from "../timeline/now";
import type { MindId } from "../timeline/types";
import { slotFor, type DeskSlot, type Layout, type Vec3 } from "./layout";
import { routeTo, type Route } from "./minds/paths";
import type { FloorSource } from "./source";

/**
 * The floor's per-frame state, shared by every object in the scene without React: the driver writes the
 * FloorState for the current instant at the start of each frame, and each object reads what it needs in its
 * own useFrame. Mutated in place, so nothing re-renders per frame.
 */
export interface FloorBus {
  source: FloorSource;
  layout: Layout;
  floor: FloorState;
  /** The present minds' state at this instant, by id. */
  byId: Map<MindId, MindNow>;
  /** Each known mind's desk, and its way there from the lift. */
  seats: Map<MindId, Seat>;
  /** Where each present mind's body is right now, written by the mind and read by coins and the camera. */
  positions: Map<MindId, [number, number, number]>;
  /** Seconds since the scene opened, for breathing and fidgets, which don't follow the replay clock. */
  clock: number;
  /** The fixture's own replay clock. */
  fixtureT: number;
  /** Width over height of the canvas. */
  aspect: number;
}

export interface Seat {
  readonly slot: DeskSlot;
  readonly route: Route;
}

/** Every mind's desk in this layout. */
export function seatsFor(source: FloorSource, layout: Layout): Map<MindId, Seat> {
  const seats = new Map<MindId, Seat>();
  for (const mind of source.minds.values()) {
    const slot = slotFor(layout, mind.pit, mind.desk);
    if (slot !== null) seats.set(mind.id, { slot, route: routeTo(layout, slot) });
  }
  return seats;
}

export function createBus(source: FloorSource, layout: Layout): FloorBus {
  const floor = source.stateAt(0);
  return {
    source,
    layout,
    floor,
    byId: new Map(floor.minds.map((mind) => [mind.id, mind])),
    seats: seatsFor(source, layout),
    positions: new Map(),
    clock: 0,
    fixtureT: 0,
    aspect: 16 / 9,
  };
}

/** Where a mind is now: its body if it is on the floor, else its desk, else null. */
export function mindPosition(bus: FloorBus, id: MindId): Vec3 | null {
  const live = bus.positions.get(id);
  if (live !== undefined) return live;
  return bus.seats.get(id)?.slot.seat ?? null;
}

export const BusContext = createContext<FloorBus | null>(null);

export function useBus(): FloorBus {
  const bus = useContext(BusContext);
  if (bus === null) throw new Error("useBus is used outside the office scene");
  return bus;
}

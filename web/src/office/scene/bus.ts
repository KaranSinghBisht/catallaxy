import { createContext, useContext } from "react";
import { Color, Vector3 } from "three";
import type { FloorState, MindNow } from "../timeline/now";
import type { MindId } from "../timeline/types";
import { slotFor, type DeskSlot, type Layout, type Vec3 } from "./layout";
import { routeTo, type Route } from "./minds/paths";
import type { Shot } from "./camera/shots";
import type { FloorSource } from "./source";

/**
 * The floor's per-frame state, shared by every object in the scene without React: the driver writes the
 * FloorState for the current instant at the start of each frame, each mind publishes its figure, and the
 * shared effects (screens, rings, dots, coins, camera) read them in their own useFrame. Mutated in place,
 * so nothing re-renders per frame.
 */
export interface FloorBus {
  source: FloorSource;
  layout: Layout;
  floor: FloorState;
  /** The present minds' state at this instant, by id. */
  byId: Map<MindId, MindNow>;
  /** Each known mind's desk, and its way there from the lift. */
  seats: Map<MindId, Seat>;
  /** What each mind on the floor looks like this frame, written by the mind itself. */
  figures: Map<MindId, Figure>;
  /** Seconds since the scene opened, for breathing and fidgets, which don't follow the replay clock. */
  clock: number;
  /** The fixture's own replay clock. */
  fixtureT: number;
  /** The clear rectangle's size in CSS pixels (the canvas less what the panels cover), updated each frame. */
  readonly viewport: { width: number; height: number };
  /** The same rectangle in the canvas's normalised device coordinates, where a projected point lands. */
  readonly clear: { left: number; right: number; bottom: number; top: number };
  /** A shot the viewer asked for (the balcony, by clicking the CFO), for the director to fly to. */
  request: { readonly shot: Shot; readonly id: number } | null;
  /**
   * The thinking minds whose thought is written out: the selected or spotlit mind and the few nearest the
   * camera. Every other thinking mind shows only its "…".
   */
  thoughts: ReadonlySet<MindId>;
}

export interface Seat {
  readonly slot: DeskSlot;
  readonly route: Route;
}

/** A mind's look this frame, for the effects drawn for every mind at once. */
export interface Figure {
  readonly id: MindId;
  /** Its desk's index across the floor. */
  readonly slot: number;
  readonly color: Color;
  /** The base of its body, in world space. */
  readonly position: Vector3;
  /** The top of its head, in world space. */
  headY: number;
  dots: number;
  glow: number;
  screen: number;
  opacity: number;
  /** In its chair, rather than on its way. */
  seated: boolean;
}

/** Every mind's desk in this layout. */
export function seatsFor(
  source: FloorSource,
  layout: Layout,
): Map<MindId, Seat> {
  const seats = new Map<MindId, Seat>();
  for (const mind of source.minds.values()) {
    const slot = slotFor(layout, mind.pit, mind.desk);
    if (slot !== null)
      seats.set(mind.id, { slot, route: routeTo(layout, slot) });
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
    figures: new Map(),
    clock: 0,
    fixtureT: 0,
    viewport: { width: 1920, height: 1080 },
    clear: { left: -1, right: 1, bottom: -1, top: 1 },
    request: null,
    thoughts: new Set(),
  };
}

/** Where a mind is now: its body if it is on the floor, else its desk, else null. */
export function mindPosition(bus: FloorBus, id: MindId): Vec3 | null {
  const figure = bus.figures.get(id);
  if (figure !== undefined)
    return [figure.position.x, figure.position.y, figure.position.z];
  return bus.seats.get(id)?.slot.seat ?? null;
}

let requests = 0;

/** Asks the director to fly to a shot the viewer chose, such as the balcony. */
export function requestShot(bus: FloorBus, shot: Shot): void {
  requests += 1;
  bus.request = { shot, id: requests };
}

export const BusContext = createContext<FloorBus | null>(null);

export function useBus(): FloorBus {
  const bus = useContext(BusContext);
  if (bus === null) throw new Error("useBus is used outside the office scene");
  return bus;
}

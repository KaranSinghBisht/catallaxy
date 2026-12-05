import type { FloorState } from "../timeline/now";
import { stateAt } from "../timeline/stateAt";
import type { MindId, MindInfo, Pit, Timeline } from "../timeline/types";
import { coinUnit } from "./coins/arcs";
import { FIXTURE_LOOP, FIXTURE_MINDS, FIXTURE_STARTING_WEALTH, fixtureStateAt } from "./fixture";
import { DEFAULT_DESKS } from "./layout";

/**
 * What the scene draws from: a compiled run (driven by the store's clock) or the fixture (on its own clock).
 * Both answer the same questions, so nothing else in the scene knows which one it has.
 */
export interface FloorSource {
  /** The run's name, or "fixture". */
  readonly name: string;
  readonly network: "testnet" | "mainnet";
  /** Every mind that can appear on the floor. */
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  readonly desks: Readonly<Record<Pit, number>>;
  /** Tinybars per coin in a desk's stack. */
  readonly coinUnit: number;
  readonly duration: number;
  /** True for the fixture, which loops on its own clock instead of the store's. */
  readonly ownClock: boolean;
  stateAt(t: number): FloorState;
}

const byId = (minds: readonly MindInfo[]): ReadonlyMap<MindId, MindInfo> => new Map(minds.map((mind) => [mind.id, mind]));

export function timelineSource(timeline: Timeline): FloorSource {
  return {
    name: timeline.run,
    network: timeline.network,
    minds: byId(timeline.minds),
    desks: timeline.desks,
    coinUnit: coinUnit(timeline.startingWealth),
    duration: timeline.duration,
    ownClock: false,
    stateAt: (t) => stateAt(timeline, t),
  };
}

export function fixtureSource(): FloorSource {
  return {
    name: "fixture",
    network: "testnet",
    minds: byId(FIXTURE_MINDS),
    desks: DEFAULT_DESKS,
    coinUnit: coinUnit(FIXTURE_STARTING_WEALTH),
    duration: FIXTURE_LOOP,
    ownClock: true,
    stateAt: fixtureStateAt,
  };
}

/** The floor before the run is loaded: the default desks, nobody at them. */
export function emptySource(): FloorSource {
  const empty: FloorState = {
    t: 0,
    minds: [],
    coins: [],
    board: { jobIndex: 0, jobId: "", family: "", brief: "", phase: "gap", step: null, bids: [], winner: null, evidence: [], scoreBp: null, void: false },
    shot: { kind: "wide" },
  };
  return { name: "", network: "testnet", minds: new Map(), desks: DEFAULT_DESKS, coinUnit: coinUnit({}), duration: 0, ownClock: false, stateAt: () => empty };
}

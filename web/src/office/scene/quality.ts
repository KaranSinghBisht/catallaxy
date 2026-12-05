import type { Quality } from "./stage/Stage";

/** The floor's picture quality, lowest first. The frame-rate monitor steps along it. */
export const LADDER: readonly Quality[] = ["low", "medium", "high"];

/** After more than this many reversals (up after down, or down after up) the floor stops trying and stays low. */
export const MAX_REVERSALS = 4;

export interface QualityState {
  readonly quality: Quality;
  /** The direction of the last step that changed the quality; 0 before any. */
  readonly last: -1 | 0 | 1;
  readonly reversals: number;
}

export const START: QualityState = { quality: "high", last: 0, reversals: 0 };

/**
 * The quality after the monitor asks for a step up or down. A request that cannot change anything (up at the top,
 * down at the bottom) is ignored: a machine that holds its frame rate is asked to step up every few seconds, and
 * counting those as flips sent every fast machine to low quality about twelve seconds after opening.
 */
export function stepQuality(state: QualityState, by: -1 | 1): QualityState {
  if (state.reversals > MAX_REVERSALS) return state;
  const index = LADDER.indexOf(state.quality);
  const next = LADDER[Math.min(LADDER.length - 1, Math.max(0, index + by))] ?? state.quality;
  if (next === state.quality) return state;
  const reversals = state.last !== 0 && state.last !== by ? state.reversals + 1 : state.reversals;
  return reversals > MAX_REVERSALS ? { quality: "low", last: by, reversals } : { quality: next, last: by, reversals };
}

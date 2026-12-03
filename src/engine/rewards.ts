import type { EngineConfig } from "./config";
import { BASIS_POINTS, TINYBARS_PER_HBAR, portionBp, splitEvenly } from "./money";
import { HOUSE, type AccountKey, type MindId } from "./types";

/**
 * Outcome reward. A job's score s in [0, 1] becomes a signal (2s − 1 when centred, so failure
 * costs money). The signal is paid from the house to the minds on the path.
 *
 * Scores are whole basis points (0–10,000) so that the arithmetic is exact and a replay gets the
 * same tinybars.
 */

export interface RewardOutcome {
  /** Tinybars. Negative when a centred job scores under one half. */
  readonly signal: number;
  /** What each action on the path receives (each mind once, with `perUniqueAuthor`). */
  readonly perShare: number;
  /** Extra for the mind that submitted the final answer. */
  readonly bonus: number;
  /** Balance changes including the house; they sum to zero. */
  readonly deltas: Readonly<Record<AccountKey, number>>;
}

export interface RewardInput {
  /** The winner of each step, in order. */
  readonly path: readonly MindId[];
  /** The mind that submitted the final answer, if the job got that far. */
  readonly finalAuthor: MindId | null;
  readonly scoreBp: number;
  readonly config: EngineConfig;
}

export function rewardSignal(scoreBp: number, config: EngineConfig): number {
  if (!Number.isInteger(scoreBp) || scoreBp < 0 || scoreBp > BASIS_POINTS) {
    throw new RangeError(`a score must be 0–${BASIS_POINTS} basis points, got ${scoreBp}`);
  }
  const shapedBp = config.centerReward ? 2 * scoreBp - BASIS_POINTS : scoreBp;
  const oneUnit = shapedBp * (TINYBARS_PER_HBAR / BASIS_POINTS);
  return portionBp(oneUnit, config.rewardScaleBp);
}

function add(deltas: Record<AccountKey, number>, account: AccountKey, amount: number): void {
  deltas[account] = (deltas[account] ?? 0) + amount;
}

function withHouse(deltas: Record<AccountKey, number>): Record<AccountKey, number> {
  const paid = Object.values(deltas).reduce((a, b) => a + b, 0);
  // `0 - paid`, not `-paid`: negating zero gives -0, which is not equal to 0 in records.
  return { ...deltas, [HOUSE]: 0 - paid };
}

export function pathRewards(input: RewardInput): RewardOutcome {
  const { path, finalAuthor, scoreBp, config } = input;
  const signal = rewardSignal(scoreBp, config);
  const deltas: Record<AccountKey, number> = {};

  if (config.rewardTarget === "final_actor") {
    const recipient = finalAuthor ?? path.at(-1);
    if (recipient !== undefined) add(deltas, recipient, signal);
    return { signal, perShare: 0, bonus: 0, deltas: withHouse(deltas) };
  }

  const targets = config.perUniqueAuthor ? [...new Set(path)] : path;
  const perShare = targets.length > 0 ? splitEvenly(signal, targets.length).share : 0;
  for (const mind of targets) add(deltas, mind, perShare);

  const bonus = finalAuthor === null ? 0 : portionBp(signal, config.bonusBp);
  if (finalAuthor !== null) add(deltas, finalAuthor, bonus);

  return { signal, perShare, bonus, deltas: withHouse(deltas) };
}

import type { MindId } from "../../timeline/types";

/**
 * Which thinking minds write their thought out. With a dozen or more minds thinking at once, the floor
 * shows every thinking mind's "…" but the words of only a few: the selected or spotlit mind, then the ones
 * nearest the camera that are on screen, up to `SHOWN` in all. A mind already showing its words keeps them
 * against a slightly nearer one, so the choice doesn't flicker as the camera drifts.
 */

export const SHOWN = 3;
const STICKY = 0.85;

export interface ThoughtCandidate {
  readonly id: MindId;
  /** Selected by the viewer, or the step's winner in the spotlight. */
  readonly forced: boolean;
  /** From the camera, in world units. */
  readonly distance: number;
  readonly onScreen: boolean;
}

export function pickThoughts(candidates: readonly ThoughtCandidate[], previous: ReadonlySet<MindId>, shown = SHOWN): Set<MindId> {
  const picked = new Set<MindId>();
  for (const candidate of candidates) if (candidate.forced) picked.add(candidate.id);
  const rest = candidates
    .filter((candidate) => candidate.onScreen && !picked.has(candidate.id))
    .map((candidate) => ({ id: candidate.id, score: candidate.distance * (previous.has(candidate.id) ? STICKY : 1) }))
    .sort((a, b) => a.score - b.score || (a.id < b.id ? -1 : 1));
  for (const { id } of rest) {
    if (picked.size >= shown) break;
    picked.add(id);
  }
  return picked;
}

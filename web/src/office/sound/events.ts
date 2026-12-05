import { indexTimeline } from "../timeline/index";
import { jobIndexAt } from "../timeline/locate";
import { GAVEL } from "../timeline/poses";
import type { Seconds, Timeline } from "../timeline/types";

/**
 * What the office should sound like between two instants of the replay: the gavel when an auction is
 * decided, a coin when a payment lands, the score's stamp, a bankruptcy and a birth. Each is timed to the
 * moment the floor shows it (stateAt), so sound and picture agree at any speed.
 */

export type SoundEvent =
  | { readonly kind: "gavel"; readonly at: Seconds }
  | { readonly kind: "coin"; readonly at: Seconds; readonly amount: number; readonly to: "mind" | "house" | "client" }
  | { readonly kind: "score"; readonly at: Seconds; readonly paid: boolean; readonly void: boolean }
  | { readonly kind: "bankrupt"; readonly at: Seconds }
  | { readonly kind: "birth"; readonly at: Seconds };

/** A score at or above one half pays the path (the reward is 2·score − 1). */
const PAYING_BP = 5_000;
/** When a newborn's chime sounds, after the lifecycle begins: as it comes through the door. */
const BIRTH_DELAY = 0.3;

const within = (at: Seconds, from: Seconds, to: Seconds): boolean => at > from && at <= to;

/** Every event in (from, to], in order. Empty when the window is empty or runs backwards (a seek). */
export function eventsBetween(timeline: Timeline, from: Seconds, to: Seconds): SoundEvent[] {
  if (!(to > from) || timeline.jobs.length === 0) return [];
  const index = indexTimeline(timeline);
  const out: SoundEvent[] = [];
  for (let i = jobIndexAt(timeline, from); i <= jobIndexAt(timeline, to); i += 1) {
    const job = timeline.jobs[i];
    const coins = index.jobs[i]?.coins ?? [];
    if (job === undefined) continue;
    for (const step of job.steps) {
      const gavel = step.phases.bid + (step.phases.act - step.phases.bid) * GAVEL;
      if (within(gavel, from, to)) out.push({ kind: "gavel", at: gavel });
    }
    for (const coin of coins) {
      const target = coin.to === "house" || coin.to === "client" ? coin.to : "mind";
      if (within(coin.end, from, to)) out.push({ kind: "coin", at: coin.end, amount: coin.amount, to: target });
    }
    if (within(job.phases.score, from, to)) out.push({ kind: "score", at: job.phases.score, paid: job.scoreBp >= PAYING_BP, void: job.void });
    if (within(job.phases.lifecycle, from, to)) for (const _ of job.deaths) out.push({ kind: "bankrupt", at: job.phases.lifecycle });
    const born = job.phases.lifecycle + BIRTH_DELAY;
    if (within(born, from, to)) for (const _ of job.births) out.push({ kind: "birth", at: born });
  }
  return out.sort((a, b) => a.at - b.at);
}

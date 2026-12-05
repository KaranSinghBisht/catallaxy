import type { JobTimeline, Timeline } from "./types";

/**
 * Jobs worth opening the office on: one that shows the desk at its best (the job stood, scored well, made
 * a real transaction and passed through several minds), one where a bankruptcy voided the job, and one
 * where a mind was born. Deterministic, so the landing page and the video show the same jobs.
 */

export interface Highlights {
  /** The best job to watch first, or null for a run with no job that stood. */
  readonly showcase: number | null;
  readonly bankruptcy: number | null;
  readonly birth: number | null;
}

const minds = (job: JobTimeline): number => new Set(job.steps.map((step) => step.winner)).size;
const traded = (job: JobTimeline): boolean => job.steps.some((step) => step.evidence?.transaction != null);
const thoughtful = (job: JobTimeline): boolean => job.steps.some((step) => Object.keys(step.thoughts).length > 0);

/** Higher is a better first watch: a clear success, a real trade, several minds, and not too long. */
function showcaseScore(job: JobTimeline): number {
  let score = job.scoreBp / 2_500; // up to 4
  if (traded(job)) score += 3;
  if (thoughtful(job)) score += 2;
  score += Math.min(minds(job), 5) * 0.5;
  if (job.steps.length > 6) score -= job.steps.length - 6;
  return score;
}

/** The index with the highest score; the earliest wins a tie. */
function best(jobs: readonly JobTimeline[], eligible: (job: JobTimeline) => boolean, score: (job: JobTimeline) => number): number | null {
  let pick: JobTimeline | null = null;
  for (const job of jobs) if (eligible(job) && (pick === null || score(job) > score(pick))) pick = job;
  return pick?.index ?? null;
}

export function pickHighlights(timeline: Timeline): Highlights {
  const { jobs } = timeline;
  return {
    showcase: best(jobs, (job) => !job.void && job.memo !== null, showcaseScore),
    // Shorter is better: the bankruptcy comes sooner.
    bankruptcy: best(jobs, (job) => job.void && job.deaths.some((death) => death.cause === "job"), (job) => -job.steps.length),
    birth: best(jobs, (job) => job.births.some((birth) => birth.parent !== null), (job) => job.births.length - job.steps.length / 10),
  };
}

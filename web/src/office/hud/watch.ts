/**
 * Watching with the director's camera: one job ("Watch a job", the bankruptcy and birth links) or the tour's
 * stops, played one after another. Pure, so the chaining can be tested; ./useWatch.ts runs it on the clock.
 */

export interface Watch {
  /** Job indices to play, in order. */
  readonly jobs: readonly number[];
  /** Which of them is playing. */
  readonly at: number;
  readonly tour: boolean;
}

export type WatchStep =
  | { readonly kind: "stay" }
  /** Go on to the next job of the watch. */
  | { readonly kind: "next"; readonly watch: Watch; readonly job: number }
  /** The watch is over: rest on this job's last instant and hand back control. */
  | { readonly kind: "end"; readonly job: number };

export const watching = (jobs: readonly number[], tour: boolean): Watch | null => (jobs.length === 0 ? null : { jobs, at: 0, tour });

/** Leaves the job being played: on to the next one, or the end of the watch. */
export function moveOn(watch: Watch): WatchStep {
  const job = watch.jobs[watch.at] ?? 0;
  const next = watch.jobs[watch.at + 1];
  return next === undefined ? { kind: "end", job } : { kind: "next", watch: { ...watch, at: watch.at + 1 }, job: next };
}

/**
 * What a watch does when the clock reaches `jobIndex`. The job being played is over once playback has run
 * into the next job, or, for the run's last job, once the clock has stopped at the end of the run.
 */
export function watchStep(watch: Watch, jobIndex: number, atRunEnd: boolean): WatchStep {
  const job = watch.jobs[watch.at];
  if (job === undefined) return { kind: "end", job: jobIndex };
  return jobIndex === job + 1 || (atRunEnd && jobIndex === job) ? moveOn(watch) : { kind: "stay" };
}

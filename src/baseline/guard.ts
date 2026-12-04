import type { DeskJob } from "../desk/types";

/** Live jobs are for training only: the baseline plays recorded jobs, at their snapshot. */
export function requireRecorded(jobs: readonly DeskJob[]): void {
  const live = jobs.filter((job) => job.snapshot === null).map((job) => job.id);
  if (live.length > 0) {
    throw new Error(`the baseline plays recorded jobs only; these have no snapshot: ${live.join(", ")}`);
  }
}

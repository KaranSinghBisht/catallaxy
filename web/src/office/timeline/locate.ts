import type { Phase } from "./now";
import { PACE } from "./pace";
import type { JobTimeline, Seconds, StepTimeline, Timeline } from "./types";

/** Where an instant falls: which job, which part of it, which step, and how far through that part. */
export interface Location {
  readonly job: JobTimeline;
  readonly phase: Phase;
  readonly step: StepTimeline | null;
  /** 0..1 through the current part. */
  readonly progress: number;
}

const through = (t: Seconds, start: Seconds, end: Seconds): number => (end <= start ? 1 : Math.min(Math.max((t - start) / (end - start), 0), 1));

/** The index of the job playing at t: the last one that has begun (the first before any has). */
export function jobIndexAt(timeline: Timeline, t: Seconds): number {
  let low = 0;
  let high = timeline.jobs.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const job = timeline.jobs[middle];
    if (job !== undefined && job.phases.brief <= t) low = middle;
    else high = middle - 1;
  }
  return Math.max(low, 0);
}

function inSteps(job: JobTimeline, t: Seconds): Location | null {
  for (const step of job.steps) {
    const { wake, bid, act, end } = step.phases;
    if (t < wake || t >= end) continue;
    if (t < bid) return { job, phase: "wake", step, progress: through(t, wake, bid) };
    if (t < act) return { job, phase: "bid", step, progress: through(t, bid, act) };
    return { job, phase: "act", step, progress: through(t, act, end) };
  }
  return null;
}

function afterSteps(job: JobTimeline, t: Seconds): Location {
  const { score, settle, rent, lifecycle, end } = job.phases;
  const last = job.steps.at(-1) ?? null;
  const gapStart = end - PACE.gap;
  if (t < settle) return { job, phase: "score", step: last, progress: through(t, score, settle) };
  if (t < rent) return { job, phase: "settle", step: last, progress: through(t, settle, rent) };
  if (t < lifecycle) return { job, phase: "rent", step: last, progress: through(t, rent, lifecycle) };
  if (t < gapStart) return { job, phase: "lifecycle", step: last, progress: through(t, lifecycle, gapStart) };
  return { job, phase: "gap", step: last, progress: through(t, gapStart, end) };
}

export function locate(timeline: Timeline, t: Seconds): Location | null {
  const job = timeline.jobs[jobIndexAt(timeline, t)];
  if (job === undefined) return null;
  const firstStep = job.steps[0]?.phases.wake ?? job.phases.score;
  if (t < firstStep) return { job, phase: "brief", step: null, progress: through(t, job.phases.brief, firstStep) };
  return inSteps(job, t) ?? afterSteps(job, t);
}

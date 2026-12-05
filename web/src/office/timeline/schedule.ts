import { PACE } from "./pace";
import type { JobPhases, Seconds, StepPhases } from "./types";

/** When each part of a job happens, given where the job starts and which parts it has. */
export interface JobShape {
  readonly steps: number;
  readonly rent: boolean;
  readonly lifecycle: boolean;
}

export interface JobSchedule {
  readonly steps: readonly StepPhases[];
  readonly phases: JobPhases;
}

const STEP_LENGTH = PACE.wake + PACE.bid + PACE.act;

export function scheduleJob(start: Seconds, shape: JobShape): JobSchedule {
  const steps: StepPhases[] = [];
  let at = start + PACE.brief;
  for (let index = 0; index < shape.steps; index += 1) {
    const wake = at;
    steps.push({ wake, bid: wake + PACE.wake, act: wake + PACE.wake + PACE.bid, end: wake + STEP_LENGTH });
    at = wake + STEP_LENGTH;
  }
  const score = at;
  const settle = score + PACE.score;
  const rent = settle + PACE.settle;
  const lifecycle = rent + (shape.rent ? PACE.rent : 0);
  const end = lifecycle + (shape.lifecycle ? PACE.lifecycle : 0) + PACE.gap;
  return { steps, phases: { brief: start, score, settle, rent, lifecycle, end } };
}

import { locate } from "../timeline/locate";
import type { Phase } from "../timeline/now";
import { GAVEL } from "../timeline/poses";
import type { JobTimeline, MindId, MindInfo, Seconds, StepTimeline, Timeline } from "../timeline/types";

/**
 * The coarse instant the panels draw: which job, which step, which part of it, and whether that part's beat
 * (the gavel in a bid, the evidence half way through an action) has passed. The clock moves every frame;
 * this changes a few times a second at most, so panels keyed on it re-render only then. It follows
 * `locate`, as `stateAt` does, so the panels and the floor always agree.
 */

export interface Moment {
  readonly jobIndex: number;
  /** Index into the job's steps while a step is played, else null. */
  readonly stepIndex: number | null;
  readonly phase: Phase;
  /** 1 once the gavel has fallen (bid) or the evidence is on the board (act); else 0. */
  readonly beat: 0 | 1;
}

/** How far through an action its evidence reaches the board, as `stateAt` reveals it (act + PACE.act / 2). */
export const EVIDENCE_AT = 0.5;

export const START: Moment = { jobIndex: 0, stepIndex: null, phase: "brief", beat: 0 };

const STEP_PHASES: ReadonlySet<Phase> = new Set(["wake", "bid", "act"]);

export function momentAt(timeline: Timeline, t: Seconds): Moment {
  const at = locate(timeline, t);
  if (at === null) return START;
  const inStep = STEP_PHASES.has(at.phase) && at.step !== null;
  const stepIndex = inStep && at.step !== null ? at.job.steps.indexOf(at.step) : -1;
  const beat = (at.phase === "bid" && at.progress >= GAVEL) || (at.phase === "act" && at.progress >= EVIDENCE_AT) ? 1 : 0;
  return { jobIndex: at.job.index, stepIndex: stepIndex >= 0 ? stepIndex : null, phase: at.phase, beat };
}

export const momentKey = (moment: Moment): string => `${moment.jobIndex}|${moment.stepIndex ?? "-"}|${moment.phase}|${moment.beat}`;

const STEP_OFFSET: Partial<Record<Phase, number>> = { wake: 0, bid: 1, act: 3 };
const AFTER_OFFSET: Partial<Record<Phase, number>> = { score: 0, settle: 1, rent: 2, lifecycle: 3, gap: 4 };
const AFTER_STEPS = 1000;

/** The order of moments inside one job: the brief, each step's wake, bid, gavel, act and evidence, then the rest. */
export function phaseRank(stepIndex: number | null, phase: Phase, beat: 0 | 1 = 0): number {
  if (phase === "brief") return 0;
  if (stepIndex !== null && STEP_PHASES.has(phase)) return 1 + stepIndex * 5 + (STEP_OFFSET[phase] ?? 0) + (phase === "wake" ? 0 : beat);
  return AFTER_STEPS + (AFTER_OFFSET[phase] ?? 0);
}

export const momentRank = (moment: Moment): number => phaseRank(moment.stepIndex, moment.phase, moment.beat);

/** True once the job's steps are over: the score, the settlement and what follows. */
export const pastSteps = (moment: Moment): boolean => momentRank(moment) >= AFTER_STEPS;

/** The step that ended the job with the reporter's memo, or null if none did. */
export const finalStep = (job: JobTimeline): StepTimeline | null => job.steps.find((step) => step.final) ?? null;

/**
 * How much of the job's memo is written at t, from 0 to 1. The reporter types through the first 85% of its
 * action, so the whole memo rests on screen for a moment before the job moves on.
 */
export function memoProgress(job: JobTimeline, t: Seconds): number {
  const step = finalStep(job);
  if (step === null || job.memo === null) return 0;
  const { act, end } = step.phases;
  if (t <= act) return 0;
  const span = (end - act) * 0.85;
  return span <= 0 ? 1 : Math.min(1, (t - act) / span);
}

/** Where ← should go: the start of the current job when well into it, else the job before. */
export function previousJob(timeline: Timeline, t: Seconds, jobIndex: number): number {
  const job = timeline.jobs[jobIndex];
  if (job !== undefined && t - job.phases.brief > 2) return jobIndex;
  return Math.max(0, jobIndex - 1);
}

export const nextJob = (timeline: Timeline, jobIndex: number): number => Math.min(timeline.jobs.length - 1, jobIndex + 1);

const indexes = new WeakMap<Timeline, ReadonlyMap<MindId, MindInfo>>();

/** The run's minds by ID, built once per timeline. */
export function mindsById(timeline: Timeline): ReadonlyMap<MindId, MindInfo> {
  const known = indexes.get(timeline);
  if (known !== undefined) return known;
  const built = new Map(timeline.minds.map((mind) => [mind.id, mind]));
  indexes.set(timeline, built);
  return built;
}

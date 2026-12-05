import { passed } from "../hud/format";
import { raceOf, wealthAt, type RacePoint } from "../hud/race";
import { jobIndexAt } from "../timeline/locate";
import type { MindId, Seconds, Timeline } from "../timeline/types";

/**
 * The chart strip's figures. Along the x axis every job has a slot of the same width, whatever its length
 * in seconds: x is "jobs done", from 0 before the first to N after the last, as in the wealth race
 * (hud/race.ts). The cursor moves through a job's slot as the job plays.
 */

export type Outcome = "pass" | "fail" | "void";

export interface ScoreBar {
  readonly index: number;
  readonly id: string;
  readonly scoreBp: number;
  readonly outcome: Outcome;
}

/** How many minds a job's lifecycle removed or added. */
export interface LifeMark {
  readonly job: number;
  readonly count: number;
}

export interface DeskChart {
  /** The desk's wealth, every living mind's summed: [0] before the first job, [k] after job k. */
  readonly total: readonly number[];
  readonly maxTotal: number;
  /** How many minds are alive at the same points. */
  readonly alive: readonly number[];
  readonly scores: readonly ScoreBar[];
  readonly births: readonly LifeMark[];
  readonly deaths: readonly LifeMark[];
  readonly jobs: number;
}

const sum = (wealth: Readonly<Record<MindId, number>>): number => Object.values(wealth).reduce((total, value) => total + value, 0);

const charts = new WeakMap<Timeline, DeskChart>();

export function deskChart(timeline: Timeline): DeskChart {
  const known = charts.get(timeline);
  if (known !== undefined) return known;
  const states = [timeline.startingWealth, ...timeline.jobs.map((job) => job.wealthAfter)];
  const total = states.map(sum);
  const marks = (count: (index: number) => number): LifeMark[] =>
    timeline.jobs.flatMap((job) => (count(job.index) > 0 ? [{ job: job.index, count: count(job.index) }] : []));
  const chart: DeskChart = {
    total,
    maxTotal: Math.max(1, ...total),
    alive: states.map((wealth) => Object.keys(wealth).length),
    scores: timeline.jobs.map((job) => ({ index: job.index, id: job.id, scoreBp: job.scoreBp, outcome: job.void ? "void" : passed(job.scoreBp) ? "pass" : "fail" })),
    births: marks((index) => timeline.jobs[index]?.births.length ?? 0),
    deaths: marks((index) => timeline.jobs[index]?.deaths.length ?? 0),
    jobs: timeline.jobs.length,
  };
  charts.set(timeline, chart);
  return chart;
}

/** The richest minds after `done` jobs, richest first: the lines the chart draws beside the desk's total. */
export function leadersAt(timeline: Timeline, done: number, count = 3): MindId[] {
  return timeline.minds
    .flatMap((mind) => {
      const wealth = wealthAt(timeline, mind.id, done);
      return wealth === undefined ? [] : [{ id: mind.id, wealth }];
    })
    .sort((a, b) => b.wealth - a.wealth || a.id.localeCompare(b.id, "en", { numeric: true }))
    .slice(0, count)
    .map((entry) => entry.id);
}

/** A mind's wealth across its life, as the race draws it (a child's line starts on its parent's). */
export function mindLine(timeline: Timeline, mind: MindId): readonly RacePoint[] {
  return raceOf(timeline).series.find((line) => line.mind === mind)?.points ?? [];
}

/** Where the cursor stands at t, from 0 (the run's start) to 1 (its end). */
export function shareAt(timeline: Timeline, t: Seconds): number {
  const count = timeline.jobs.length;
  const job = timeline.jobs[jobIndexAt(timeline, t)];
  if (job === undefined || count === 0) return 0;
  const length = job.phases.end - job.phases.brief;
  const through = length <= 0 ? 0 : Math.min(1, Math.max(0, (t - job.phases.brief) / length));
  return (job.index + through) / count;
}

/** The instant under a point of the strip: the inverse of `shareAt`, for seeking by click or drag. */
export function timeAtShare(timeline: Timeline, share: number): Seconds {
  const count = timeline.jobs.length;
  if (count === 0) return 0;
  const along = Math.min(1, Math.max(0, share)) * count;
  const job = timeline.jobs[Math.min(count - 1, Math.floor(along))];
  if (job === undefined) return 0;
  return job.phases.brief + (along - job.index) * (job.phases.end - job.phases.brief);
}

export interface ChartBox {
  readonly width: number;
  readonly height: number;
}

/** An SVG polyline's points for a line over the job slots: x is jobs done out of `jobs`, y a value out of `top`. */
export function linePoints(points: readonly RacePoint[], jobs: number, top: number, box: ChartBox): string {
  const spanX = Math.max(1, jobs);
  const spanY = top > 0 ? top : 1;
  return points.map((point) => `${((point.x / spanX) * box.width).toFixed(1)},${((1 - point.y / spanY) * box.height).toFixed(1)}`).join(" ");
}

/** The desk's total as line points. */
export const totalPoints = (chart: DeskChart, box: ChartBox): string =>
  linePoints(
    chart.total.map((y, x) => ({ x, y })),
    chart.jobs,
    chart.maxTotal,
    box,
  );

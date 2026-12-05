import type { MindId, MindInfo, Timeline } from "../timeline/types";

/**
 * The wealth race: each mind's wealth across the run as a line. x counts the jobs done (0 before the first),
 * y is tinybars. A child's line starts on its parent's line, at the parent's wealth before the job it was
 * born in; a bankrupt mind's line drops to zero after the job that broke it, where a marker ends it.
 */

export interface RacePoint {
  readonly x: number;
  readonly y: number;
}

export interface RaceSeries {
  readonly mind: MindId;
  readonly role: string;
  readonly points: readonly RacePoint[];
  /** The x where the line ends in bankruptcy, or null for a mind that lived. */
  readonly diedAt: number | null;
  /** The parent whose line it branches from, or null for a founder or a fresh seed. */
  readonly branchFrom: MindId | null;
}

export interface Race {
  readonly series: readonly RaceSeries[];
  readonly maxX: number;
  readonly maxY: number;
}

/** A mind's wealth after x jobs: its starting wealth at 0, else the wealth recorded after job x. */
export function wealthAt(timeline: Timeline, mind: MindId, x: number): number | undefined {
  return x === 0 ? timeline.startingWealth[mind] : timeline.jobs[x - 1]?.wealthAfter[mind];
}

function seriesOf(timeline: Timeline, info: MindInfo): RaceSeries {
  const points: RacePoint[] = [];
  const born = info.bornAfterJob;
  let branchFrom: MindId | null = null;
  if (born !== null && info.parent !== null) {
    const branch = wealthAt(timeline, info.parent, born);
    if (branch !== undefined) {
      points.push({ x: born, y: branch });
      branchFrom = info.parent;
    }
  }
  const last = info.diedInJob ?? timeline.jobs.length;
  for (let x = born === null ? 0 : born + 1; x <= last; x += 1) {
    const y = wealthAt(timeline, info.id, x);
    if (y !== undefined) points.push({ x, y });
  }
  const diedAt = info.diedInJob === null ? null : info.diedInJob + 1;
  if (diedAt !== null) points.push({ x: diedAt, y: 0 });
  return { mind: info.id, role: info.role, points, diedAt, branchFrom };
}

const races = new WeakMap<Timeline, Race>();

/** Every mind's line, worked out once per timeline. */
export function raceOf(timeline: Timeline): Race {
  const known = races.get(timeline);
  if (known !== undefined) return known;
  const series = timeline.minds.map((mind) => seriesOf(timeline, mind));
  const maxY = Math.max(1, ...series.flatMap((line) => line.points.map((point) => point.y)));
  const race = { series, maxX: Math.max(1, timeline.jobs.length), maxY };
  races.set(timeline, race);
  return race;
}

/** An SVG path through the points, scaled into the box. */
export function linePath(points: readonly RacePoint[], x: (value: number) => number, y: (value: number) => number): string {
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`).join(" ");
}

/** How far the race is revealed: to the start of the current job, or past it once its births are done. */
export const revealedTo = (jobIndex: number, done: boolean): number => jobIndex + (done ? 1 : 0);

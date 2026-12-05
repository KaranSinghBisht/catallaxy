import { formatScore } from "../../lib/format";
import { pickHighlights } from "./highlights";
import type { JobTimeline, Seconds, Timeline } from "./types";

/**
 * The short tour of a run: the job that shows the desk at its best, then a bankruptcy, then a birth. Each
 * stop is one whole job, so a viewer who gives the page two minutes sees the mechanism end to end.
 */

export interface TourStop {
  readonly kind: "showcase" | "bankruptcy" | "birth";
  /** Index into Timeline.jobs. */
  readonly job: number;
  readonly title: string;
  /** Why this job is worth watching, in one line. */
  readonly line: string;
  readonly start: Seconds;
  readonly end: Seconds;
}

function showcaseLine(job: JobTimeline): string {
  const minds = new Set(job.steps.map((step) => step.winner)).size;
  const traded = job.steps.some((step) => step.evidence?.transaction != null);
  return `${minds} minds, ${job.steps.length} steps${traded ? ", a real transaction on Hedera" : ""}, scored ${formatScore(job.scoreBp)}.`;
}

function bankruptcyLine(job: JobTimeline): string {
  const broke = job.deaths.find((death) => death.cause === "job")?.mind ?? "A mind";
  return `${broke} runs out of money during the job, so the job is void.`;
}

const minds = (n: number): string => (n === 1 ? "1 mind" : `${n} minds`);

function birthLine(job: JobTimeline): string {
  const [only] = job.births;
  if (job.births.length === 1 && only !== undefined) return only.parent === null ? `${only.mind} is born.` : `${only.mind} is born from ${only.parent}.`;
  const born = `${minds(job.births.length)} are born`;
  if (job.deaths.length === 0) return `${born}.`;
  return `${minds(job.deaths.length)} ${job.deaths.length === 1 ? "goes" : "go"} bankrupt and ${born}.`;
}

const birthTitle = (job: JobTimeline): string => (job.births.length === 1 ? "A birth" : `${job.births.length} births`);

const STOPS: readonly { readonly kind: TourStop["kind"]; readonly title: (job: JobTimeline) => string; readonly line: (job: JobTimeline) => string }[] = [
  { kind: "showcase", title: () => "A job done well", line: showcaseLine },
  { kind: "bankruptcy", title: () => "A bankruptcy", line: bankruptcyLine },
  { kind: "birth", title: birthTitle, line: birthLine },
];

/** The run's stops in the order to watch them. A job that would appear twice appears once, as the earlier stop. */
export function tourOf(timeline: Timeline): readonly TourStop[] {
  const picks = pickHighlights(timeline);
  const seen = new Set<number>();
  const out: TourStop[] = [];
  for (const { kind, title, line } of STOPS) {
    const index = picks[kind];
    const job = index === null ? undefined : timeline.jobs[index];
    if (job === undefined || seen.has(job.index)) continue;
    seen.add(job.index);
    out.push({ kind, job: job.index, title: title(job), line: line(job), start: job.phases.brief, end: job.phases.end });
  }
  return out;
}

/** The stop after the one on this job, or null when the tour is over (or the job is not a stop). */
export function nextStop(stops: readonly TourStop[], job: number): TourStop | null {
  const at = stops.findIndex((stop) => stop.job === job);
  return at < 0 ? null : (stops[at + 1] ?? null);
}

/** How long the whole tour plays at 1×. */
export const tourSeconds = (stops: readonly TourStop[]): Seconds => stops.reduce((sum, stop) => sum + (stop.end - stop.start), 0);

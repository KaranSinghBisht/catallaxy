import type { MindId, Timeline } from "../timeline/types";

/**
 * Where the scrubber draws each job, bankruptcy and birth, as fractions of the run (0 to 1). Jobs span their
 * brief to their end; deaths and births sit where the job's lifecycle part begins.
 */

export interface JobMark {
  readonly index: number;
  readonly id: string;
  readonly family: string;
  readonly start: number;
  readonly end: number;
  readonly void: boolean;
  readonly scoreBp: number;
}

export interface EventMark {
  readonly job: number;
  readonly at: number;
  readonly minds: readonly MindId[];
}

export interface TrackMarks {
  readonly jobs: readonly JobMark[];
  readonly deaths: readonly EventMark[];
  readonly births: readonly EventMark[];
}

const cache = new WeakMap<Timeline, TrackMarks>();

export function trackMarks(timeline: Timeline): TrackMarks {
  const known = cache.get(timeline);
  if (known !== undefined) return known;
  const span = timeline.duration > 0 ? timeline.duration : 1;
  const share = (t: number): number => Math.min(1, Math.max(0, t / span));
  const jobs = timeline.jobs.map(
    (job): JobMark => ({ index: job.index, id: job.id, family: job.family, start: share(job.phases.brief), end: share(job.phases.end), void: job.void, scoreBp: job.scoreBp }),
  );
  const events = (pick: (index: number) => readonly MindId[]): EventMark[] =>
    timeline.jobs.flatMap((job) => {
      const minds = pick(job.index);
      return minds.length === 0 ? [] : [{ job: job.index, at: share(job.phases.lifecycle), minds }];
    });
  const marks: TrackMarks = {
    jobs,
    deaths: events((index) => timeline.jobs[index]?.deaths.map((death) => death.mind) ?? []),
    births: events((index) => timeline.jobs[index]?.births.map((birth) => birth.mind) ?? []),
  };
  cache.set(timeline, marks);
  return marks;
}

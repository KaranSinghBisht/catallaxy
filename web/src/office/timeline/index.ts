import { jobCoins, rewards, type CoinPlan } from "./flows";
import type { MindId, MindInfo, Timeline } from "./types";

/** What `stateAt` needs about each job, worked out once per timeline and kept. */
export interface JobIndex {
  /** Who was alive when the job began. */
  readonly alive: readonly MindId[];
  /** Each of them's wealth when the job began. */
  readonly before: Readonly<Record<MindId, number>>;
  readonly coins: readonly CoinPlan[];
  readonly rewards: ReadonlyMap<MindId, number>;
  readonly dying: ReadonlySet<MindId>;
  readonly newborn: ReadonlySet<MindId>;
  readonly parents: ReadonlySet<MindId>;
}

export interface TimelineIndex {
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  /** Each mind's place in Timeline.minds, so lists of minds keep one order. */
  readonly order: ReadonlyMap<MindId, number>;
  readonly jobs: readonly JobIndex[];
}

const cache = new WeakMap<Timeline, TimelineIndex>();

function build(timeline: Timeline): TimelineIndex {
  const founders = timeline.minds.filter((mind) => mind.bornAfterJob === null).map((mind) => mind.id);
  const jobs = timeline.jobs.map((job, index): JobIndex => {
    const previous = timeline.jobs[index - 1];
    const before = previous === undefined ? timeline.startingWealth : previous.wealthAfter;
    return {
      alive: previous === undefined ? founders : Object.keys(previous.wealthAfter),
      before,
      coins: jobCoins(job),
      rewards: rewards(job),
      dying: new Set(job.deaths.map((death) => death.mind)),
      newborn: new Set(job.births.map((birth) => birth.mind)),
      parents: new Set(job.births.flatMap((birth) => (birth.parent === null ? [] : [birth.parent]))),
    };
  });
  return {
    minds: new Map(timeline.minds.map((mind) => [mind.id, mind])),
    order: new Map(timeline.minds.map((mind, position) => [mind.id, position])),
    jobs,
  };
}

export function indexTimeline(timeline: Timeline): TimelineIndex {
  const known = cache.get(timeline);
  if (known !== undefined) return known;
  const built = build(timeline);
  cache.set(timeline, built);
  return built;
}

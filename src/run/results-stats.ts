import { seededRng } from "../engine/rng";

/**
 * The arithmetic behind `npm run results`: means per family, a paired comparison of two held-out
 * evaluations job by job, and the training curve. Pure functions over scores in basis points.
 */

export interface JobScore {
  readonly id: string;
  readonly family: string;
  readonly scoreBp: number;
}

export interface Pass {
  readonly repeat: number;
  readonly scores: readonly JobScore[];
}

const mean = (values: readonly number[]): number => (values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length);

/** Each job's score averaged over the passes that played it, 0–1. */
export function perJob(passes: readonly Pass[]): Map<string, { family: string; score: number }> {
  const sums = new Map<string, { family: string; total: number; count: number }>();
  for (const pass of passes) {
    for (const job of pass.scores) {
      const entry = sums.get(job.id) ?? { family: job.family, total: 0, count: 0 };
      sums.set(job.id, { family: entry.family, total: entry.total + job.scoreBp / 10_000, count: entry.count + 1 });
    }
  }
  return new Map([...sums].map(([id, entry]) => [id, { family: entry.family, score: entry.total / entry.count }]));
}

/** The mean score per family, and over all jobs, from per-job means. */
export function byFamily(jobs: ReadonlyMap<string, { family: string; score: number }>): Map<string, { jobs: number; mean: number }> {
  const groups = new Map<string, number[]>();
  for (const { family, score } of jobs.values()) groups.set(family, [...(groups.get(family) ?? []), score]);
  const out = new Map([...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, scores]) => [family, { jobs: scores.length, mean: mean(scores) }]));
  out.set("all", { jobs: jobs.size, mean: mean([...jobs.values()].map((job) => job.score)) });
  return out;
}

export interface Paired {
  readonly jobs: number;
  /** Mean of (after − before) over the jobs both played, 0–1 scale. */
  readonly meanDiff: number;
  /** A 95% interval for meanDiff, from resampling the jobs. */
  readonly low: number;
  readonly high: number;
  readonly better: number;
  readonly worse: number;
  readonly same: number;
}

/** The jobs' mean differences resampled with replacement; the 2.5% and 97.5% points of their means. */
function bootstrap(diffs: readonly number[], rounds: number, seed: number): { low: number; high: number } {
  const rng = seededRng(seed);
  const means: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    let total = 0;
    for (let draw = 0; draw < diffs.length; draw += 1) total += diffs[Math.floor(rng.next() * diffs.length)] ?? 0;
    means.push(total / diffs.length);
  }
  means.sort((a, b) => a - b);
  return { low: means[Math.floor(rounds * 0.025)] ?? Number.NaN, high: means[Math.ceil(rounds * 0.975) - 1] ?? Number.NaN };
}

/** `after` against `before`, job by job, over the jobs both evaluations played. */
export function paired(before: ReadonlyMap<string, { score: number }>, after: ReadonlyMap<string, { score: number }>, rounds = 10_000, seed = 1): Paired {
  const diffs = [...after].flatMap(([id, job]) => {
    const earlier = before.get(id);
    return earlier === undefined ? [] : [job.score - earlier.score];
  });
  const { low, high } = diffs.length === 0 ? { low: Number.NaN, high: Number.NaN } : bootstrap(diffs, rounds, seed);
  const tolerance = 1e-9;
  return {
    jobs: diffs.length,
    meanDiff: mean(diffs),
    low,
    high,
    better: diffs.filter((diff) => diff > tolerance).length,
    worse: diffs.filter((diff) => diff < -tolerance).length,
    same: diffs.filter((diff) => Math.abs(diff) <= tolerance).length,
  };
}

export interface TrainingJob {
  readonly number: number;
  readonly id: string;
  readonly family: string;
  readonly scoreBp: number;
  readonly void: boolean;
  readonly deaths: number;
  readonly births: number;
}

export interface Block {
  readonly first: number;
  readonly last: number;
  readonly mean: number;
  /** Over the jobs that stood (a void job's score paid nothing). */
  readonly meanStanding: number;
  readonly voids: number;
  readonly deaths: number;
  readonly births: number;
}

/** Training in blocks of `size` jobs, in the order they were played. */
export function trainingBlocks(jobs: readonly TrainingJob[], size: number): Block[] {
  if (!Number.isInteger(size) || size < 1) throw new Error("a block holds a whole number of jobs, at least 1");
  const ordered = [...jobs].sort((a, b) => a.number - b.number);
  const blocks: Block[] = [];
  for (let start = 0; start < ordered.length; start += size) {
    const part = ordered.slice(start, start + size);
    const standing = part.filter((job) => !job.void);
    blocks.push({
      first: part[0]?.number ?? 0,
      last: part.at(-1)?.number ?? 0,
      mean: mean(part.map((job) => job.scoreBp / 10_000)),
      meanStanding: mean(standing.map((job) => job.scoreBp / 10_000)),
      voids: part.length - standing.length,
      deaths: part.reduce((sum, job) => sum + job.deaths, 0),
      births: part.reduce((sum, job) => sum + job.births, 0),
    });
  }
  return blocks;
}

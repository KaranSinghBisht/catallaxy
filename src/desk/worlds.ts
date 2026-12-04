import type { Job } from "../engine/ports";
import type { FactSource } from "./facts";
import type { Mover } from "./mover";
import type { Provider } from "./provider";
import type { Trader } from "./trader";
import { deskJobSchema, type DeskJob } from "./types";

/** What a job's tools and its checker share: one view of the facts, one way to trade, one to add liquidity and one to schedule moves. */
export interface JobWorld {
  readonly facts: FactSource;
  readonly trader: Trader;
  readonly mover: Mover;
  readonly provider: Provider;
}

/** The desk's part of an engine job. Throws if the job was not made by `toEngineJob`. */
export function deskJobOf(job: Job): DeskJob {
  return deskJobSchema.parse(job.data);
}

/**
 * The engine's view of a desk job. Minds are shown `brief` only: the rest, which includes the
 * hidden rule, travels in `data` for the tools and the checker.
 */
export function toEngineJob(job: DeskJob): Job {
  return { id: job.id, brief: job.brief, data: job };
}

/** Hands every caller the same world for a job, so the checker judges against the facts the tools showed. */
export class JobWorlds {
  private readonly worlds = new Map<string, JobWorld>();

  constructor(private readonly open: (job: DeskJob) => JobWorld) {}

  forJob(job: DeskJob): JobWorld {
    const known = this.worlds.get(job.id);
    if (known !== undefined) return known;
    const world = this.open(job);
    this.worlds.set(job.id, world);
    return world;
  }

  /** Forgets a finished job. */
  close(jobId: string): void {
    this.worlds.delete(jobId);
  }
}

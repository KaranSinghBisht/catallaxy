import type { CheckerPort, Evidence, Job, JobView, ToolResult, ToolsPort, Verdict } from "../engine/ports";
import type { Rng } from "../engine/rng";
import type { Mind } from "../engine/types";
import type { SimJobData } from "../model/standin";

/**
 * The simulated world the stand-in minds work in: jobs that need evidence from some roles, a tool
 * that turns a mind's attempt into good or bad evidence, and a checker shaped like the desk's
 * (a wrong decision scores zero; a right one scores 0.6 plus up to 0.2 for findings and 0.2 for
 * not wasting steps).
 */

export function simJob(id: string, needs: readonly string[]): Job {
  const data: SimJobData = { needs };
  return { id, brief: `Needs evidence from: ${needs.join(", ")}`, data };
}

/** `count` jobs, each needing one to three of the given analyst roles. */
export function simJobs(count: number, analystRoles: readonly string[], rng: Rng, prefix = "sim"): Job[] {
  return Array.from({ length: count }, (_, index) => {
    const size = 1 + Math.floor(rng.next() * Math.min(3, analystRoles.length));
    const pool = [...analystRoles];
    const needs: string[] = [];
    while (needs.length < size && pool.length > 0) {
      needs.push(...pool.splice(Math.floor(rng.next() * pool.length), 1));
    }
    return simJob(`${prefix}-${String(index + 1).padStart(3, "0")}`, needs.sort());
  });
}

export class SimTools implements ToolsPort {
  async run(mind: Mind, input: unknown, _view: JobView): Promise<ToolResult> {
    const good = typeof input === "object" && input !== null && (input as { good?: unknown }).good === true;
    return { output: good ? "good" : "bad", ok: good, final: mind.terminal };
  }
}

export interface SimCheckerOptions {
  /** The chance that a final answer built on missing or bad evidence is right anyway. */
  readonly luck: number;
}

export class SimChecker implements CheckerPort {
  constructor(
    private readonly rng: Rng,
    private readonly options: SimCheckerOptions = { luck: 0.2 },
  ) {}

  async score(job: Job, evidence: readonly Evidence[]): Promise<Verdict> {
    const needs = (job.data as SimJobData).needs;
    const final = evidence.find((item) => item.final);
    if (final === undefined) return { scoreBp: 0, notes: ["no final answer"] };

    const work = evidence.filter((item) => !item.final);
    const covered = needs.filter((role) => work.some((item) => item.role === role && item.ok));
    const sound = covered.length === needs.length && final.ok;
    const right = sound || this.rng.next() < this.options.luck;
    if (!right) return { scoreBp: 0, notes: ["wrong decision"] };

    const useful = work.filter((item) => item.ok && needs.includes(item.role)).length;
    const findingsBp = Math.floor((2_000 * covered.length) / needs.length);
    const thriftBp = work.length === 0 ? 0 : Math.floor((2_000 * Math.min(useful, needs.length)) / work.length);
    return { scoreBp: 6_000 + findingsBp + thriftBp, notes: [sound ? "sound" : "lucky"] };
  }
}

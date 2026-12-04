import type { DeskJob } from "../desk/types";
import type { EngineConfig } from "../engine/config";
import { StopRun } from "../engine/ports";
import { mean } from "../run/report";
import { playSolo, type SoloPorts, type SoloRecord } from "./play";

/** The held-out loop for the single agent: every job, `repeat` times. A stop keeps the complete passes. */

export interface JobScore {
  readonly id: string;
  readonly family: string;
  readonly scoreBp: number;
  readonly end: string;
}

export interface Pass {
  readonly repeat: number;
  readonly scores: JobScore[];
}

export interface PassHooks {
  /** Called with each finished job, to save it and print a line. */
  readonly onJob: (repeat: number, job: DeskJob, record: SoloRecord) => void;
  readonly onStop: (job: DeskJob, reason: string) => void;
}

export async function runPasses(
  jobs: readonly DeskJob[],
  repeat: number,
  ports: SoloPorts,
  config: EngineConfig,
  hooks: PassHooks,
): Promise<Pass[]> {
  const passes: Pass[] = [];
  for (let n = 1; n <= repeat; n += 1) {
    const scores: JobScore[] = [];
    passes.push({ repeat: n, scores });
    for (const job of jobs) {
      try {
        const record = await playSolo(job, ports, config);
        scores.push({ id: job.id, family: job.family, scoreBp: record.verdict.scoreBp, end: record.end });
        hooks.onJob(n, job, record);
      } catch (error) {
        if (!(error instanceof StopRun)) throw error;
        hooks.onStop(job, error.message);
        return passes;
      }
    }
  }
  return passes;
}

/** The same fields as the held-out summary, so one reader handles both. */
export function summarise(
  passes: readonly Pass[],
  jobs: number,
  fields: { run: string; model: string; spend: unknown },
  population: { label: string; agent: "economy" | "single"; afterTrainingJobs: number } = { label: "baseline", agent: "single", afterTrainingJobs: 0 },
) {
  const complete = passes.filter((pass) => pass.scores.length === jobs);
  const means = complete.map((pass) => mean(pass.scores.map((score) => score.scoreBp)) / 10_000);
  return {
    run: fields.run,
    ...population,
    model: fields.model,
    jobs,
    completePasses: complete.length,
    meanOfPasses: mean(means),
    lowestPass: means.length === 0 ? null : Math.min(...means),
    highestPass: means.length === 0 ? null : Math.max(...means),
    spend: fields.spend,
    passes,
  };
}

import { z } from "zod";
import { summarise } from "../baseline/passes";
import type { RunFiles } from "./files";

/**
 * Held-out passes are frozen (no money moves, nobody is born or dies), so the passes of one population
 * can run side by side, one process each: `heldout --pass <n>` writes `heldout-<label>-r<n>.json`. This
 * combines them into `heldout-<label>.json`, the summary `results` and the dashboard read, in the same
 * shape a single process playing every pass writes.
 */

const spendSchema = z.object({ calls: z.number(), inputTokens: z.number(), outputTokens: z.number(), nano: z.number() });

const scoreSchema = z.object({ id: z.string(), family: z.string(), scoreBp: z.number(), end: z.string() });

const passSummarySchema = z.object({
  run: z.string(),
  label: z.string(),
  agent: z.literal("economy"),
  model: z.string(),
  jobs: z.number().int().min(0),
  afterTrainingJobs: z.number().int().min(0),
  spend: spendSchema.nullable(),
  passes: z.array(z.object({ repeat: z.number().int(), scores: z.array(scoreSchema) })).length(1),
});

type PassSummary = z.infer<typeof passSummarySchema>;
type Spend = z.infer<typeof spendSchema>;

/** The summary one pass writes when it runs on its own. */
export const passSummaryName = (label: string, pass: number): string => `heldout-${label}-r${pass}`;

function readPass(files: RunFiles, run: string, label: string, pass: number, jobs: number): PassSummary {
  const name = passSummaryName(label, pass);
  const raw = files.loadSummary(name);
  if (raw === null) throw new Error(`there is no ${name}.json: play that pass first (--pass ${pass})`);
  const parsed = passSummarySchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${name}.json is not the summary of one held-out pass`);
  const part = parsed.data;
  if (part.run !== run || part.label !== label || part.passes[0]?.repeat !== pass) throw new Error(`${name}.json belongs to another run, label or pass`);
  if (part.jobs !== jobs) throw new Error(`${name}.json was played on ${part.jobs} jobs, not the ${jobs} given`);
  return part;
}

function addSpend(parts: readonly PassSummary[]): Spend | null {
  const spends = parts.flatMap((part) => (part.spend === null ? [] : [part.spend]));
  if (spends.length === 0) return null;
  return spends.reduce((sum, spend) => ({
    calls: sum.calls + spend.calls,
    inputTokens: sum.inputTokens + spend.inputTokens,
    outputTokens: sum.outputTokens + spend.outputTokens,
    nano: sum.nano + spend.nano,
  }));
}

function same<T>(values: readonly T[], what: string): T {
  const distinct = [...new Set(values)];
  const only = distinct[0];
  if (distinct.length !== 1 || only === undefined) throw new Error(`the passes differ in ${what} (${distinct.join(", ")}): play them again`);
  return only;
}

/** Combines passes 1 to `repeat` of `label` into `heldout-<label>.json` and returns that summary. */
export function mergePasses(files: RunFiles, run: string, label: string, repeat: number, jobs: number): ReturnType<typeof summarise> {
  const parts = Array.from({ length: repeat }, (_, index) => readPass(files, run, label, index + 1, jobs));
  const afterTrainingJobs = same(parts.map((part) => part.afterTrainingJobs), "the training jobs played before them");
  const model = same(parts.map((part) => part.model), "model");
  const passes = parts.flatMap((part) => part.passes);
  const summary = summarise(passes, jobs, { run, model, spend: addSpend(parts) }, { label, agent: "economy", afterTrainingJobs });
  files.saveSummary(`heldout-${label}`, summary);
  return summary;
}

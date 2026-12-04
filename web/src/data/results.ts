import type { RunData } from "./loadRun";
import type { HeldoutSummary } from "./schemas";

/** What the Results page shows. Only data that exists is returned; nothing is filled in. */

export interface TrainingScore {
  readonly number: number;
  readonly jobId: string;
  readonly family: string;
  readonly scoreBp: number;
  readonly void: boolean;
}

export function trainingScores(jobs: RunData["jobs"]): TrainingScore[] {
  return jobs.map(({ job, record }) => ({ number: record.number, jobId: record.jobId, family: job.family, scoreBp: record.verdict.scoreBp, void: record.void }));
}

export type HeldoutKind = "gen0" | "final" | "baseline" | "other";

export interface HeldoutRow {
  readonly kind: HeldoutKind;
  readonly title: string;
  readonly summary: HeldoutSummary;
}

const TITLES: Record<HeldoutKind, string> = {
  gen0: "Generation 0",
  final: "Final population",
  baseline: "Baseline",
  other: "Held-out pass",
};

/**
 * The held-out passes in reading order. The label "gen0" is generation 0 and "baseline" is the
 * single agent with every tool. Of the other labels, the one taken after the most training jobs
 * is the final population; any further ones are listed under their own label.
 */
export function heldoutRows(summaries: readonly HeldoutSummary[]): HeldoutRow[] {
  const others = summaries.filter((s) => s.label !== "gen0" && s.label !== "baseline").sort((a, b) => b.afterTrainingJobs - a.afterTrainingJobs);
  const finalLabel = others[0]?.label;
  const rows = summaries.map((summary): HeldoutRow => {
    const kind: HeldoutKind = summary.label === "gen0" ? "gen0" : summary.label === "baseline" ? "baseline" : summary.label === finalLabel ? "final" : "other";
    const title = kind === "other" ? `${TITLES.other} "${summary.label}"` : TITLES[kind];
    return { kind, title, summary };
  });
  const order: Record<HeldoutKind, number> = { gen0: 0, other: 1, final: 2, baseline: 3 };
  return rows.sort((a, b) => order[a.kind] - order[b.kind] || a.summary.afterTrainingJobs - b.summary.afterTrainingJobs);
}

/** A run whose summary names the scripted expert is a pipeline test, whatever its scores. */
export function isScripted(run: Pick<RunData, "summary">): boolean {
  return run.summary?.model === "scripted";
}

export const SCRIPTED_LABEL = "Scripted expert: a pipeline test, not a result";

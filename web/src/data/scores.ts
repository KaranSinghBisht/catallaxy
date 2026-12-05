import { fetchJson } from "./fetchJson";
import type { LoadOptions } from "./loadRun";
import { heldoutRows, type HeldoutKind } from "./results";
import { heldoutSummarySchema, type HeldoutSummary, type IndexEntry } from "./schemas";

/** A run's three held-out means, for the board of runs. Null where the run has no such test. */
export interface RunScores {
  readonly founders: number | null;
  readonly trained: number | null;
  readonly single: number | null;
}

export const NO_SCORES: RunScores = { founders: null, trained: null, single: null };

/**
 * Reads the small summary file of each held-out test the index lists for a run. A summary that cannot be read
 * leaves its figure empty on the board: the run's own Results page reports the problem in full.
 */
export async function loadScores(entry: IndexEntry, options: LoadOptions): Promise<RunScores> {
  const read = (label: string): Promise<HeldoutSummary | null> =>
    fetchJson(`${options.base}/${entry.name}/heldout-${encodeURIComponent(label)}.json`, heldoutSummarySchema, options.fetcher).catch(() => null);
  const summaries = (await Promise.all(entry.heldout.map(read))).filter((summary): summary is HeldoutSummary => summary !== null);
  const rows = heldoutRows(summaries);
  const mean = (kind: HeldoutKind): number | null => rows.find((row) => row.kind === kind)?.summary.meanOfPasses ?? null;
  return { founders: mean("gen0"), trained: mean("final"), single: mean("baseline") };
}

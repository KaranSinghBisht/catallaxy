import type { IndexEntry } from "../data/schemas";

/** The economy's figures, summed over the published runs, for the front page. */

export interface Totals {
  readonly runs: number;
  readonly jobs: number;
  readonly born: number;
  readonly bankrupt: number;
}

/** Scripted pipeline tests and runs with no job played are left out: they are not results. */
export const played = (entry: IndexEntry): boolean => entry.model !== "scripted" && entry.jobsRun > 0;

export function totalsOf(entries: readonly IndexEntry[]): Totals {
  const counted = entries.filter(played);
  const sum = (pick: (entry: IndexEntry) => number): number => counted.reduce((total, entry) => total + pick(entry), 0);
  return {
    runs: counted.length,
    jobs: sum((entry) => entry.jobsRun),
    born: sum((entry) => entry.minds + entry.dead),
    bankrupt: sum((entry) => entry.dead),
  };
}

export interface NamedTotals {
  /** Minds, living and bankrupt, in runs whose minds are named on ENS. */
  readonly minds: number;
  readonly runs: number;
  /** The name every run's registry sits under, such as "catallaxy.eth". */
  readonly root: string | null;
}

export function namedTotals(entries: readonly IndexEntry[]): NamedTotals {
  const named = entries.filter((entry) => entry.ens !== undefined);
  const first = named[0]?.ens;
  return {
    minds: named.reduce((total, entry) => total + entry.minds + entry.dead, 0),
    runs: named.length,
    root: first === undefined ? null : first.split(".").slice(1).join("."),
  };
}

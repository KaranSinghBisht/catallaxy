import type { IndexEntry } from "../../data/schemas";

/** The figures of every run the model played, in one ruled line under the header. */

export interface Totals {
  readonly runs: number;
  readonly jobs: number;
  readonly born: number;
  readonly bankrupt: number;
  readonly named: number;
}

/** Scripted pipeline tests and runs with no job played are left out: they are not results. */
export function totalsOf(entries: readonly IndexEntry[]): Totals {
  const played = entries.filter((entry) => entry.model !== "scripted" && entry.jobsRun > 0);
  const sum = (pick: (entry: IndexEntry) => number): number => played.reduce((total, entry) => total + pick(entry), 0);
  return {
    runs: played.length,
    jobs: sum((entry) => entry.jobsRun),
    born: sum((entry) => entry.minds + entry.dead),
    bankrupt: sum((entry) => entry.dead),
    named: played.filter((entry) => entry.ens !== undefined).length,
  };
}

export function HomeStrip({ entries }: { readonly entries: readonly IndexEntry[] }) {
  const totals = totalsOf(entries);
  if (totals.runs === 0) return null;
  const cells: readonly (readonly [string, string | number])[] = [
    ["Runs played by the model", totals.runs],
    ["Training jobs", totals.jobs],
    ["Minds born", totals.born],
    ["Went bankrupt", totals.bankrupt],
    ["Runs named on ENS", totals.named],
    ["Settled on", "Hedera testnet"],
    ["Names on", "ENSv2, Sepolia"],
  ];
  return (
    <div className="strip" role="region" aria-label="Figures of every run" tabIndex={0}>
      <dl className="strip__inner">
        {cells.map(([label, value]) => (
          <div className="strip__cell" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

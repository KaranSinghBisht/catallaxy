import { TableScroll } from "../../components/common";
import type { HeldoutRow } from "../../data/results";
import { formatMeanOfJobs, plural } from "../../lib/format";

/** Held-out means with the range of the passes. Each row is drawn on the same 0 to 1 scale. */

function RangeBar({ row }: { readonly row: HeldoutRow }) {
  const { meanOfPasses, lowestPass, highestPass } = row.summary;
  const pct = (value: number): number => Math.min(100, Math.max(0, value * 100));
  const low = lowestPass ?? meanOfPasses;
  const high = highestPass ?? meanOfPasses;
  const label = `Mean ${formatMeanOfJobs(meanOfPasses)}, passes from ${formatMeanOfJobs(low)} to ${formatMeanOfJobs(high)}, on a scale of 0 to 1`;
  return (
    <span className="range" role="img" aria-label={label}>
      <span className="range__span" style={{ left: `${pct(low)}%`, width: `${Math.max(0.8, pct(high) - pct(low))}%` }} />
      <span className="range__mean" style={{ left: `${pct(meanOfPasses)}%` }} />
    </span>
  );
}

export function HeldoutTable({ rows }: { readonly rows: readonly HeldoutRow[] }) {
  return (
    <TableScroll label="Held-out results">
      <table className="heldout">
        <thead>
          <tr>
            <th scope="col">Population</th>
            <th scope="col" className="num">
              Mean
            </th>
            <th scope="col" className="num">
              Range of passes
            </th>
            <th scope="col">0 to 1</th>
            <th scope="col">Basis</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { summary } = row;
            return (
              <tr key={summary.label}>
                <th scope="row">
                  {row.title}
                  {summary.model === "scripted" ? <span className="tag">scripted: a pipeline test, not a result</span> : null}
                  <div className="muted mono">{summary.label}</div>
                </th>
                <td className="num">{summary.completePasses === 0 ? "n/a" : formatMeanOfJobs(summary.meanOfPasses)}</td>
                <td className="num">{summary.lowestPass === null || summary.highestPass === null ? "n/a" : `${formatMeanOfJobs(summary.lowestPass)} to ${formatMeanOfJobs(summary.highestPass)}`}</td>
                <td className="range-cell">{summary.completePasses === 0 ? null : <RangeBar row={row} />}</td>
                <td className="muted">
                  {plural(summary.completePasses, "complete pass", "complete passes")} of {plural(summary.jobs, "job")}; after {plural(summary.afterTrainingJobs, "training job")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}

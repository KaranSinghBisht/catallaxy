import type { ReactNode } from "react";
import { bidRule } from "../data/bids";
import type { RunData } from "../data/loadRun";
import { heldoutRows, type HeldoutKind } from "../data/results";

/** The run's figures in one ruled line under the header, the same on every page of the run. */

const score = (value: number): string => value.toFixed(3);

function Cell({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="strip__cell">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The trained desk's held-out mean, coloured by whether training raised or lowered it. */
function Trained({ founders, trained }: { readonly founders: number | null; readonly trained: number }) {
  if (founders === null) return <>{score(trained)}</>;
  const change = trained - founders;
  const tone = change > 0 ? "gain" : change < 0 ? "lossy" : "";
  return (
    <>
      {score(trained)}{" "}
      <span className={tone}>
        {change > 0 ? "+" : change < 0 ? "−" : ""}
        {score(Math.abs(change))}
      </span>
    </>
  );
}

export function SessionStrip({ run }: { readonly run: RunData }) {
  const rows = heldoutRows(run.heldout);
  const mean = (kind: HeldoutKind): number | null => rows.find((row) => row.kind === kind)?.summary.meanOfPasses ?? null;
  const [founders, trained, single] = [mean("gen0"), mean("final"), mean("baseline")];
  const summary = run.summary;
  const names = run.deployment?.ens?.parent;
  const bids = run.bidScheme === null ? null : bidRule(run.bidScheme);
  return (
    <div className="strip" role="region" aria-label={`Figures of ${run.name}`} tabIndex={0}>
      <dl className="strip__inner">
        <Cell label="Run">
          {run.name} <small>Hedera {run.network}</small>
        </Cell>
        {summary === null ? null : (
          <>
            <Cell label="Training jobs">
              {summary.jobsRunInAll} <small>mean {summary.meanScore.toFixed(2)}</small>
            </Cell>
            <Cell label="Minds">
              {summary.minds} <small>alive</small> {summary.dead} <small>bankrupt</small>
            </Cell>
          </>
        )}
        {founders === null ? null : <Cell label="Founders, held-out">{score(founders)}</Cell>}
        {trained === null ? null : (
          <Cell label="Trained desk, held-out">
            <Trained founders={founders} trained={trained} />
          </Cell>
        )}
        {single === null ? null : <Cell label="One agent, every tool">{score(single)}</Cell>}
        {bids === null ? null : (
          <Cell label="Bid rule">
            <span title={bids.does}>{bids.name}</span> <small>{bids.source}</small>
          </Cell>
        )}
        <Cell label="Names on ENS">{names === undefined ? <small>not named</small> : names}</Cell>
      </dl>
    </div>
  );
}

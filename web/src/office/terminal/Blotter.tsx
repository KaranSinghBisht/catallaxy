import { useEffect, useMemo, useRef } from "react";
import type { MindId } from "../timeline/types";
import { deskTotals, sparkPoints, STATE_LABEL, type BlotterRow } from "./blotterRows";
import { amt, direction, MARK, type Direction } from "./format";
import { Delta, Pane, type Select } from "./parts";

/**
 * Pane 1: every mind on the floor, richest first. A row flashes green or red when a payment lands on it;
 * clicking a row opens the mind's page. The rows come from ./blotterRows.ts and change only when a payment
 * lands or the moment does, never per frame.
 */

const SPARK = { width: 40, height: 12 };

type Flashes = ReadonlyMap<MindId, Direction>;

/**
 * Which rows to flash: those whose wealth differs from the last render's, in the same job. A flash stays on
 * its row until the row's wealth changes again, so one payment does not cut another's short; moving to
 * another job flashes nothing, because then every row differs.
 */
function useFlashes(rows: readonly BlotterRow[], scope: string): Flashes {
  const seen = useRef<{ scope: string; wealth: ReadonlyMap<MindId, number>; flashes: Flashes }>({ scope, wealth: new Map(), flashes: new Map() });
  const flashes = useMemo(() => {
    const prior = seen.current;
    const next = new Map<MindId, Direction>();
    if (prior.scope !== scope) return next;
    for (const row of rows) {
      const before = prior.wealth.get(row.id);
      const kept = prior.flashes.get(row.id);
      if (before !== undefined && before !== row.wealth) next.set(row.id, direction(row.wealth - before));
      else if (kept !== undefined) next.set(row.id, kept);
    }
    return next;
  }, [rows, scope]);
  useEffect(() => {
    seen.current = { scope, wealth: new Map(rows.map((row) => [row.id, row.wealth])), flashes };
  }, [rows, scope, flashes]);
  return flashes;
}

function Spark({ values }: { readonly values: readonly number[] }) {
  const first = values[0] ?? 0;
  const last = values.at(-1) ?? 0;
  return (
    <svg
      className={`term-spark term-${direction(last - first)}`}
      viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
      width={SPARK.width}
      height={SPARK.height}
      aria-hidden="true"
    >
      <polyline points={sparkPoints(values, SPARK.width, SPARK.height)} />
    </svg>
  );
}

interface RowProps {
  readonly row: BlotterRow;
  readonly flash: Direction | undefined;
  readonly selected: boolean;
  readonly onSelect: Select;
}

function Row({ row, flash, selected, onSelect }: RowProps) {
  const change = row.change;
  return (
    <tr
      className={`term-row term-row--${row.state}${flash === undefined ? "" : ` is-flash-${flash}`}${selected ? " is-selected" : ""}`}
      onClick={() => onSelect(row.id)}
    >
      <th scope="row">
        {/* The row's own click selects too, for the pointer; the button is what the keyboard reaches. */}
        <button type="button" className="term-id" aria-pressed={selected} title={`${row.id}: open its page`}>
          {row.id}
        </button>
      </th>
      <td className="term-cell--role">{row.role}</td>
      <td className="term-num term-cell--wealth">{amt(row.wealth)}</td>
      <td className="term-num">
        {change === null ? (
          <span className="term-new">NEW</span>
        ) : (
          <>
            <span className={`term-${direction(change)}`} aria-hidden="true">
              {MARK[direction(change)]}
            </span>
            <Delta value={change} />
          </>
        )}
      </td>
      <td className="term-num">{row.bid === null ? "" : amt(row.bid)}</td>
      <td className="term-cell--state">{STATE_LABEL[row.state]}</td>
      <td className="term-cell--spark">
        <Spark values={row.spark} />
      </td>
    </tr>
  );
}

export interface BlotterProps {
  readonly rows: readonly BlotterRow[];
  /** The job on screen: wealth that differs because the job changed does not flash. */
  readonly jobId: string;
  readonly selected: MindId | null;
  readonly onSelect: Select;
}

export function Blotter({ rows, jobId, selected, onSelect }: BlotterProps) {
  const flashes = useFlashes(rows, jobId);
  const totals = deskTotals(rows);
  return (
    <Pane
      n={1}
      title="BLOTTER"
      className="term-blotter"
      meta={
        <>
          {totals.minds} MINDS · DESK {amt(totals.wealth)} <Delta value={totals.change} />
        </>
      }
    >
      <div className="term-scroll">
        <table className="term-table term-table--blotter">
          {/* Fixed widths (panes.css), so a bid or a state appearing does not shift the columns. */}
          <colgroup>
            {["mind", "role", "wealth", "change", "bid", "state", "spark"].map((column) => (
              <col key={column} className={`term-col--${column}`} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">MIND</th>
              <th scope="col">ROLE</th>
              <th scope="col" className="term-num">
                WEALTH
              </th>
              <th scope="col" className="term-num">
                CHG JOB
              </th>
              <th scope="col" className="term-num">
                BID
              </th>
              <th scope="col">STATE</th>
              <th scope="col">
                <span className="visually-hidden">Wealth over the last jobs</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const flash = flashes.get(row.id);
              // A new key on a new payment remounts the row, which is what restarts its flash.
              return (
                <Row
                  key={flash === undefined ? row.id : `${row.id}:${row.wealth}`}
                  row={row}
                  flash={flash}
                  selected={row.id === selected}
                  onSelect={onSelect}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </Pane>
  );
}

import { amt, direction, MARK, stamp } from "./format";
import { MindRef, Pane, PartyRef, TxLink, type Select } from "./parts";
import { KIND_LABEL, type TapeRow, type Tick } from "./tapeLines";

/**
 * Pane 5, the tape: time and sales. Every payment that has landed, newest first, with its transaction on
 * HashScan; bankruptcies and births as inverse-video lines. And the ticker under the command line: each
 * mind's side of the latest payments, moving across.
 */

function Status({ row, network }: { readonly row: TapeRow; readonly network: string }) {
  if (row.status === "settled") return <TxLink network={network} id={row.transaction} />;
  if (row.status === "pending") {
    return (
      <span className="term-dim" title="Owed now; sent on Hedera when the job settles">
        owed
      </span>
    );
  }
  return row.kind === "refund" || row.kind === "bid" ? (
    <span className="term-dim" title="A void job's bids are undone off-chain: nothing was sent">
      void
    </span>
  ) : null;
}

function Payment({ row, network, onSelect }: { readonly row: TapeRow; readonly network: string; readonly onSelect: Select }) {
  return (
    <li className={`term-tape__row term-tape__row--${row.kind}`}>
      <span className="term-dim">{stamp(row.at)}</span>
      <span className="term-tape__kind">{KIND_LABEL[row.kind]}</span>
      <span className="term-tape__parties">
        {row.from === null ? null : <PartyRef party={row.from} onSelect={onSelect} />}
        <span className="term-dim" aria-label="to">
          →
        </span>
        {row.to === null ? null : <PartyRef party={row.to} onSelect={onSelect} />}
      </span>
      <span className="term-num">{amt(row.amount ?? 0)}</span>
      <span className="term-tape__tx">
        <Status row={row} network={network} />
      </span>
    </li>
  );
}

function Lifecycle({ row, onSelect }: { readonly row: TapeRow; readonly onSelect: Select }) {
  return (
    <li className={`term-tape__event term-tape__event--${row.kind}`}>
      <span className="term-tape__flag">
        {stamp(row.at)} {KIND_LABEL[row.kind]}
      </span>{" "}
      {row.mind === null ? null : <MindRef id={row.mind} onSelect={onSelect} />} <span>{row.note}</span>
    </li>
  );
}

export function TapeRows({ rows, network, onSelect, empty }: { readonly rows: readonly TapeRow[]; readonly network: string; readonly onSelect: Select; readonly empty: string }) {
  if (rows.length === 0) return <p className="term-quiet">{empty}</p>;
  return (
    <ol className="term-tape">
      {rows.map((row) =>
        row.amount === null ? <Lifecycle key={row.key} row={row} onSelect={onSelect} /> : <Payment key={row.key} row={row} network={network} onSelect={onSelect} />,
      )}
    </ol>
  );
}

export function Tape({ rows, network, onSelect }: { readonly rows: readonly TapeRow[]; readonly network: string; readonly onSelect: Select }) {
  return (
    <Pane n={5} title="TAPE" className="term-tapepane" meta="TIME · KIND · FROM → TO · HBAR">
      <div className="term-scroll">
        <TapeRows rows={rows} network={network} onSelect={onSelect} empty="Nothing has been paid yet." />
      </div>
    </Pane>
  );
}

function TickItem({ tick }: { readonly tick: Tick }) {
  if (tick.delta === null) {
    return (
      <span className={`term-tick term-tick--${tick.kind}`}>
        <span className="term-tick__flag">
          {tick.mind} {KIND_LABEL[tick.kind]}
        </span>
      </span>
    );
  }
  const way = direction(tick.delta);
  return (
    <span className="term-tick">
      <span className="term-cool">{tick.mind}</span>{" "}
      <span className={`term-${way}`}>
        {MARK[way]}
        {amt(Math.abs(tick.delta))}
      </span>{" "}
      <span className="term-dim">{KIND_LABEL[tick.kind]}</span>
    </span>
  );
}

/**
 * The ticker. The items are drawn twice so the strip can loop without a gap; the copy is hidden from screen
 * readers, and under reduced motion the strip stands still (terminal.css).
 */
export function Ticker({ ticks, playing }: { readonly ticks: readonly Tick[]; readonly playing: boolean }) {
  return (
    <div className={`term-ticker${playing ? "" : " is-held"}`} aria-label="Latest payments">
      {ticks.length === 0 ? (
        <span className="term-quiet">NO PAYMENTS YET</span>
      ) : (
        <div className="term-ticker__track">
          {[false, true].map((copy) => (
            <span key={String(copy)} className="term-ticker__run" aria-hidden={copy}>
              {ticks.map((tick) => (
                <TickItem key={tick.key} tick={tick} />
              ))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

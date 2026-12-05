import type { ReactNode } from "react";
import { hashscanTxUrl } from "../hud/format";
import type { MindId, Party } from "../timeline/types";
import { amt, direction, isMind, partyName } from "./format";

/** The pieces every terminal panel shares: the numbered pane, a mind's id as a button, an amount, a HashScan link. */

interface PaneProps {
  /** The pane's number, as on a desk terminal: "1 BLOTTER". */
  readonly n: number;
  readonly title: string;
  /** Figures at the right of the header. */
  readonly meta?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Pane({ n, title, meta, className, children }: PaneProps) {
  const id = `term-pane-${n}`;
  return (
    <section className={`term-pane${className === undefined ? "" : ` ${className}`}`} aria-labelledby={id}>
      <header className="term-pane__head">
        <h2 id={id} className="term-pane__tag">
          <span className="term-pane__n">{n}</span> {title}
        </h2>
        {meta === undefined ? null : <div className="term-pane__meta">{meta}</div>}
      </header>
      {children}
    </section>
  );
}

export type Select = (id: MindId) => void;

/** A mind's id as a button that opens its page. */
export function MindRef({ id, onSelect, selected = false }: { readonly id: MindId; readonly onSelect: Select; readonly selected?: boolean }) {
  return (
    <button type="button" className="term-id" aria-pressed={selected} onClick={() => onSelect(id)} title={`${id}: open its page`}>
      {id}
    </button>
  );
}

/** A mind as a button, or the house or the client as a plain label. */
export function PartyRef({ party, onSelect }: { readonly party: Party; readonly onSelect: Select }) {
  return isMind(party) ? <MindRef id={party} onSelect={onSelect} /> : <span className="term-party">{partyName(party)}</span>;
}

/** A signed amount in green or red; zero and unsigned amounts keep the pane's colour. */
export function Delta({ value, signed = true }: { readonly value: number; readonly signed?: boolean }) {
  return <span className={`term-num term-${direction(value)}`}>{amt(value, { sign: signed })}</span>;
}

/** A link to a transaction on HashScan; nothing when the id is not one HashScan can show. */
export function TxLink({ network, id, label = "tx" }: { readonly network: string; readonly id: string | null; readonly label?: string }) {
  const href = id === null ? null : hashscanTxUrl(network, id);
  if (href === null) return null;
  return (
    <a className="term-link" href={href} target="_blank" rel="noopener noreferrer">
      {label}
      <span aria-hidden="true">↗</span>
      <span className="visually-hidden"> (opens HashScan in a new tab)</span>
    </a>
  );
}

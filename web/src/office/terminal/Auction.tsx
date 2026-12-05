import { amt } from "./format";
import type { Book, Wire } from "./job";
import { MindRef, Pane, type Select } from "./parts";

/**
 * Pane 3, the auction: the book of the step being played (or of an earlier step the viewer picked), every
 * bid in order with a bar for its size, the winner marked. Pane 4, the wire: what each asked mind answered,
 * with its recorded thought when the run has them, and who was asked and who said yes when it does not.
 */

const BOOK_STATE: Readonly<Record<Book["state"], string>> = { open: "ASKING", bidding: "BIDS UP", closed: "CLOSED" };

export interface StepTabsProps {
  /** How many of the job's steps have begun. */
  readonly begun: number;
  /** The step shown, as an index. */
  readonly shown: number | null;
  /** The step picked by hand, or null while the pane follows the replay. */
  readonly picked: number | null;
  readonly onPick: (step: number | null) => void;
}

/** One button per step begun, and LIVE to follow the replay again. */
function StepTabs({ begun, shown, picked, onPick }: StepTabsProps) {
  if (begun === 0) return null;
  return (
    <span className="term-tabs" role="group" aria-label="Which step's book to show">
      {Array.from({ length: begun }, (_, index) => (
        <button key={index} type="button" className="term-tab" aria-pressed={shown === index} onClick={() => onPick(index)}>
          S{index + 1}
        </button>
      ))}
      <button type="button" className="term-tab" aria-pressed={picked === null} onClick={() => onPick(null)} title="Follow the step being played">
        LIVE
      </button>
    </span>
  );
}

function BookRows({ book, onSelect }: { readonly book: Book; readonly onSelect: Select }) {
  if (book.state === "open")
    return (
      <p className="term-quiet">
        {book.asked === 0 ? "The last step: only the reporters may bid." : `${book.asked} minds are being asked whether they want this step.`}
      </p>
    );
  if (book.rows.length === 0) return <p className="term-quiet">Nobody wanted this step.</p>;
  return (
    <table className="term-table term-book">
      <thead>
        <tr>
          <th scope="col" className="term-num">
            #
          </th>
          <th scope="col">MIND</th>
          <th scope="col">ROLE</th>
          <th scope="col" className="term-num">
            BID
          </th>
          <th scope="col">DEPTH</th>
        </tr>
      </thead>
      <tbody>
        {book.rows.map((row, index) => (
          <tr key={row.mind} className={row.won ? "is-won" : ""}>
            <td className="term-num term-book__rank">{index + 1}</td>
            <th scope="row">
              <MindRef id={row.mind} onSelect={onSelect} />
            </th>
            <td>{row.role}</td>
            <td className="term-num">{amt(row.amount)}</td>
            <td className="term-book__depth">
              <span className="term-bar" style={{ width: `${Math.max(2, Math.round(row.depth * 100))}%` }} />
              {row.won ? <span className="term-book__won">WON</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The step's figures, beside its tabs: the pane's header is too narrow to hold them. */
function BookCounts({ book }: { readonly book: Book }) {
  return (
    <span className="term-auction__counts">
      {book.asked === 0 ? "REPORTERS ONLY" : `${book.asked} ASKED`} · {book.wanting} WANT IT
    </span>
  );
}

export interface AuctionProps extends StepTabsProps {
  readonly book: Book | null;
  readonly onSelect: Select;
}

export function Auction({ book, onSelect, ...tabs }: AuctionProps) {
  return (
    <Pane
      n={3}
      title="AUCTION"
      className="term-auction"
      meta={
        book === null ? (
          "NO STEP YET"
        ) : (
          <>
            S{book.step} · <span className={book.state === "closed" ? "term-white" : ""}>{BOOK_STATE[book.state]}</span>
          </>
        )
      }
    >
      <div className="term-auction__tabs">
        <StepTabs {...tabs} />
        {book === null ? null : <BookCounts book={book} />}
      </div>
      <div className="term-scroll">
        {book === null ? <p className="term-quiet">The auction opens when the first step is called.</p> : <BookRows book={book} onSelect={onSelect} />}
      </div>
    </Pane>
  );
}

function WireLines({ wire, onSelect }: { readonly wire: Wire; readonly onSelect: Select }) {
  return (
    <ol className="term-wire">
      {wire.lines.map((line) => (
        <li key={line.mind} className={`term-wire__line term-wire__line--${line.said}`}>
          <MindRef id={line.mind} onSelect={onSelect} /> <span className="term-wire__role">{line.role}</span>{" "}
          <span className={line.said === "yes" ? "term-up" : "term-dim"}>{line.said === "yes" ? "YES" : "NO"}</span>
          {line.thought === null ? null : <span className="term-wire__thought"> {line.thought}</span>}
        </li>
      ))}
    </ol>
  );
}

export interface WirePaneProps {
  readonly wire: Wire | null;
  /** The step the wire is for, counting from 1. */
  readonly step: number | null;
  readonly onSelect: Select;
}

export function WirePane({ wire, step, onSelect }: WirePaneProps) {
  const meta = wire === null || step === null ? "QUIET" : `S${step} · ${wire.recorded ? "THOUGHTS AS RECORDED" : "ANSWERS ONLY"}`;
  return (
    <Pane n={4} title="WIRE" className="term-wirepane" meta={meta}>
      <div className="term-scroll">
        {wire === null ? (
          <p className="term-quiet">Each asked mind&rsquo;s answer comes over the wire when a step is called.</p>
        ) : (
          <>
            {wire.recorded ? null : <p className="term-note">This run did not record the minds&rsquo; thoughts. It records who was asked and who said yes.</p>}
            {wire.reportersOnly ? <p className="term-note">The job&rsquo;s last allowed step: nobody was asked, and only the reporters could bid.</p> : null}
            <WireLines wire={wire} onSelect={onSelect} />
            {wire.passed.length === 0 ? null : (
              <p className="term-wire__passed">
                <span className="term-dim">SAID NO ({wire.passed.length})</span> {wire.passed.join(" ")}
              </p>
            )}
          </>
        )}
      </div>
    </Pane>
  );
}

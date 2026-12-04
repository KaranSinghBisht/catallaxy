import { Amount, MindTag } from "../../components/common";
import { formatHbar } from "../../lib/format";
import type { StepView } from "../../data/stepView";
import type { Evidence, JobRecord, Network } from "../../data/schemas";
import { EvidenceItem } from "./EvidenceItem";

/**
 * One step's auction as a bid ladder: every mind that woke, a bar for its bid, the winner marked,
 * then who was paid, then what the winner did.
 */

interface Props {
  readonly view: StepView;
  readonly mode: JobRecord["mode"] | null;
  /** The scale of the bars, in tinybars. */
  readonly scale: number;
  readonly evidence: Evidence | null;
  readonly roleOf: (id: string) => string | null;
  /** The run's network, for links to the transactions a step made. */
  readonly network?: Network | null;
}

function StepPayment({ view, roleOf, mode }: Pick<Props, "view" | "roleOf" | "mode">) {
  return (
    <p className="step__pay">
      <MindTag id={view.winner} role={roleOf(view.winner)} />{" "}
      {mode === "test" ? (
        <>bids <Amount tinybars={view.amount} /> and acts once. Nothing is paid because held-out jobs are frozen.</>
      ) : (
        <>pays <Amount tinybars={view.amount} /> to {view.paidTo === "house" ? "the house (first step)" : <MindTag id={view.paidTo} role={roleOf(view.paidTo)} />}, then acts once.</>
      )}
    </p>
  );
}

export function StepCard({ view, mode, scale, evidence, roleOf, network = null }: Props) {
  return (
    <li className="step rise" aria-label={`Step ${view.step}`}>
      <div className="step__head">
        <span className="step__no mono">Step {view.step}</span>
        {view.final ? <span className="tag tag--good">final step</span> : null}
        <span className="muted step__awake">{view.bidders.length === 1 ? "1 mind woke" : `${view.bidders.length} minds woke`}</span>
      </div>

      <ol className="ladder" aria-label={`Bids at step ${view.step}`}>
        {view.bidders.map((bidder) => {
          const won = bidder.mind === view.winner;
          const width = bidder.bid === null ? 0 : Math.max(2, (bidder.bid / scale) * 100);
          return (
            <li key={bidder.mind} className={`ladder__row${won ? " ladder__row--won" : ""}`}>
              <span className="ladder__who">
                <MindTag id={bidder.mind} role={roleOf(bidder.mind)} />
              </span>
              <span className="ladder__bar" aria-hidden="true">
                <span style={{ width: `${width}%` }} />
              </span>
              <span className="ladder__bid mono">{bidder.bid === null ? "no bid on record" : formatHbar(bidder.bid)}</span>
              {won ? <span className="tag tag--win">wins</span> : <span aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      <StepPayment mode={mode} view={view} roleOf={roleOf} />

      {evidence === null ? (
        <p className="muted">
          The action is recorded as hash <span className="mono">{view.actionHash.slice(0, 16)}&hellip;</span>. Its input and output are in the published trace file.
        </p>
      ) : (
        <EvidenceItem evidence={evidence} network={network} />
      )}
    </li>
  );
}

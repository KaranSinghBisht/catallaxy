import type { CSSProperties } from "react";
import type { JobTimeline, MindId, MindInfo, StepTimeline } from "../timeline/types";
import { hbar } from "./format";
import { Icon } from "./icons";
import { pastSteps, type Moment } from "./moment";
import { MindChip, Panel, PartyChip, roleStyle } from "./Panel";

/** This step's bids, highest first, with the winner in gold once the gavel falls; after the steps, the chain. */

export interface BidLadderProps {
  readonly job: JobTimeline;
  readonly moment: Moment;
  readonly bids: readonly { readonly mind: MindId; readonly amount: number }[];
  readonly winner: MindId | null;
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  readonly selected: MindId | null;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onSelect: (id: MindId) => void;
}

/** "24 asked · 5 want it", or the terminal step, where nobody is asked and only reporters may bid. */
export function bidCounts(step: StepTimeline | null, moment: Moment): string | null {
  if (step === null) return null;
  const wanting = moment.phase === "wake" ? "" : ` · ${step.awake.length} want it`;
  if (step.asked.length === 0) return `last step: reporters only${wanting}`;
  return `${step.asked.length} asked${wanting}`;
}

function Ladder({
  bids,
  winner,
  minds,
  selected,
  onSelect,
  stepKey,
}: Pick<BidLadderProps, "bids" | "winner" | "minds" | "selected" | "onSelect"> & { readonly stepKey: string }) {
  const top = Math.max(1, ...bids.map((bid) => bid.amount));
  return (
    <ol className={`hud-ladder${winner === null ? "" : " has-winner"}`}>
      {bids.map((bid, index) => {
        const role = minds.get(bid.mind)?.role ?? "unknown";
        const won = bid.mind === winner;
        const style = { ...roleStyle(role), "--i": index, "--w": (bid.amount / top).toFixed(3) } as CSSProperties;
        return (
          <li key={`${stepKey}-${bid.mind}`} className={`hud-bid${won ? " is-winner" : ""}`} style={style}>
            <MindChip id={bid.mind} role={role} onSelect={onSelect} selected={selected === bid.mind} />
            <span className="hud-bid__bar" aria-hidden="true">
              <span className="hud-bid__fill" />
            </span>
            <span className="hud-bid__amount">{hbar(bid.amount)}</span>
            <span className="hud-bid__won" aria-hidden={!won}>
              {won ? (
                <>
                  <Icon name="gavel" size={12} /> won
                </>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Chain({ job, minds, onSelect }: Pick<BidLadderProps, "job" | "minds" | "onSelect">) {
  return (
    <>
      <p className="hud-ladder__note">
        Each winner paid its bid to the mind before it; the first paid the house. The client then pays everyone on the path by the score.
      </p>
      <ol className="hud-chain">
        {job.steps.map((step) => (
          <li key={step.step} className="hud-chain__row" style={roleStyle(minds.get(step.winner)?.role ?? "unknown")}>
            <span className="hud-chain__n">{step.step}</span>
            <MindChip id={step.winner} role={minds.get(step.winner)?.role ?? "unknown"} onSelect={onSelect} bare />
            {step.paidTo === step.winner ? (
              // It won the step after its own, so the bid stayed with it.
              <span className="hud-chain__verb">kept its bid</span>
            ) : (
              <>
                <span className="hud-chain__verb">paid</span>
                {step.paidTo === "house" ? (
                  <PartyChip label="house" />
                ) : (
                  <MindChip id={step.paidTo} role={minds.get(step.paidTo)?.role ?? "unknown"} onSelect={onSelect} bare />
                )}
              </>
            )}
            <span className="hud-chain__amount">{hbar(step.amount)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

function Waiting({ moment, step }: { readonly moment: Moment; readonly step: StepTimeline | null }) {
  if (moment.phase === "brief") return <p className="hud-ladder__idle">The brief is on the board. Every living mind will be asked whether it wants step 1.</p>;
  const who = step === null || step.asked.length === 0 ? "the reporters" : `${step.asked.length} minds`;
  return (
    <p className="hud-ladder__idle">
      Asking {who} whether they want step {step?.step ?? ""}
      <span className="hud-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </p>
  );
}

export function BidLadder({ job, moment, bids, winner, minds, selected, collapsed, onToggle, onSelect }: BidLadderProps) {
  const step = moment.stepIndex === null ? null : (job.steps[moment.stepIndex] ?? null);
  const counts = bidCounts(step, moment);
  const showLadder = bids.length > 0 && (moment.phase === "bid" || moment.phase === "act");
  const title = pastSteps(moment) ? "Who paid whom" : step === null ? "Bids" : `Bids · step ${step.step}`;
  return (
    <Panel
      id="hud-bids"
      title={title}
      meta={counts === null ? undefined : <span className="hud-meta">{counts}</span>}
      collapsed={collapsed}
      onToggle={onToggle}
      className="hud-bids-panel"
    >
      {showLadder ? (
        <Ladder bids={bids} winner={winner} minds={minds} selected={selected} onSelect={onSelect} stepKey={`${job.id}-${step?.step ?? 0}`} />
      ) : pastSteps(moment) ? (
        job.steps.length === 0 ? (
          <p className="hud-ladder__idle">Nobody wanted the first step.</p>
        ) : (
          <Chain job={job} minds={minds} onSelect={onSelect} />
        )
      ) : (
        <Waiting moment={moment} step={step} />
      )}
    </Panel>
  );
}

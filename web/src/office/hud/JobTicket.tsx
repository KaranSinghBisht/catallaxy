import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { BoardNow } from "../timeline/now";
import type { JobTimeline, MindId, MindInfo } from "../timeline/types";
import { finalStep, momentRank, pastSteps, phaseRank, type Moment } from "./moment";
import { Panel, roleStyle } from "./Panel";
import { EvidenceList, ScoreStamp } from "./TicketParts";

/** The job ticket: the client's brief, the steps, the evidence so far, the memo and the checker's score. */

/** The paper's step limit: a job ends at step 8 if no memo has ended it sooner. */
export const MAX_STEPS = 8;

export type DotState = "done" | "current" | "left" | "unused";

export interface StepDot {
  readonly state: DotState;
  /** The role whose colour fills the dot: the step's winner, once known. */
  readonly role: string | null;
  readonly label: string;
}

/** The eight dots of the step track at a moment. Future steps look alike, so the track never gives away the end. */
export function stepDots(job: JobTimeline, moment: Moment, winner: MindId | null, minds: ReadonlyMap<MindId, MindInfo>): StepDot[] {
  const done = pastSteps(moment);
  return Array.from({ length: MAX_STEPS }, (_, index): StepDot => {
    const step = job.steps[index];
    const roleOf = (id: MindId): string | null => minds.get(id)?.role ?? null;
    if (step !== undefined && (done || (moment.stepIndex !== null && index < moment.stepIndex))) {
      return { state: "done", role: roleOf(step.winner), label: `Step ${index + 1}: ${step.winner} won` };
    }
    if (step !== undefined && index === moment.stepIndex) {
      return { state: "current", role: winner === null ? null : roleOf(winner), label: `Step ${index + 1}: now` };
    }
    return { state: done ? "unused" : "left", role: null, label: done ? `Step ${index + 1}: not needed` : `Step ${index + 1}: to come` };
  });
}

export function endText(job: JobTimeline): string {
  if (job.endReason === "step_limit") return `Hit the ${MAX_STEPS}-step limit without a memo`;
  if (job.endReason === "nobody_awake") return `Nobody wanted step ${job.steps.length + 1}`;
  return job.memo === null ? `Ended at step ${job.steps.length}` : `The memo ended it at step ${job.steps.length}`;
}

function StepTrack({ job, moment, winner, minds }: { readonly job: JobTimeline; readonly moment: Moment; readonly winner: MindId | null; readonly minds: ReadonlyMap<MindId, MindInfo> }) {
  const dots = stepDots(job, moment, winner, minds);
  const current = moment.stepIndex === null ? null : moment.stepIndex + 1;
  const caption = pastSteps(moment) ? endText(job) : current === null ? `Up to ${MAX_STEPS} steps` : `Step ${current} of ${MAX_STEPS} at most`;
  return (
    <div className="hud-steps">
      <ol className="hud-steps__dots" aria-label={caption}>
        {dots.map((dot, index) => (
          <li key={index} className={`hud-step hud-step--${dot.state}${dot.role === null ? "" : " has-role"}`} style={dot.role === null ? undefined : roleStyle(dot.role)} title={dot.label}>
            <span className="visually-hidden">{dot.label}</span>
          </li>
        ))}
      </ol>
      <p className="hud-steps__caption">{caption}</p>
    </div>
  );
}

function Brief({ text, live }: { readonly text: string; readonly live: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 170;
  return (
    <div className={`hud-brief${live ? " is-live" : ""}`}>
      <p className={`hud-brief__text${long && !open ? " is-clamped" : ""}`}>{text}</p>
      {long ? (
        <button type="button" className="hud-textbtn" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : "Read the whole brief"}
        </button>
      ) : null}
    </div>
  );
}

export interface JobTicketProps {
  readonly job: JobTimeline;
  readonly board: BoardNow;
  readonly moment: Moment;
  readonly network: string;
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  /** The memo as it is being typed, or null before the reporter starts. */
  readonly memo: ReactNode;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onSelect: (id: MindId) => void;
}

export function JobTicket({ job, board, moment, network, minds, memo, collapsed, onToggle, onSelect }: JobTicketProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const final = finalStep(job);
  const writing = final !== null && job.memo !== null && momentRank(moment) >= phaseRank(job.steps.indexOf(final), "act");
  // The memo shows on its own; the reporter's evidence would only repeat it.
  const evidence = board.evidence.filter((item) => job.memo === null || item !== final?.evidence);
  const scored = board.scoreBp !== null;
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    element.scrollTo({ top: moment.phase === "brief" ? 0 : element.scrollHeight, behavior: "smooth" });
  }, [job.index, moment.phase, evidence.length, writing, scored]);
  return (
    <Panel id="hud-ticket" title="Job ticket" meta={<span className="hud-meta">{job.id}</span>} collapsed={collapsed} onToggle={onToggle} className="hud-ticket-panel">
      <div ref={scroller} className="hud-ticket">
        <section className="hud-section" aria-label="The client's brief">
          <h3 className="hud-label">The client asks</h3>
          <Brief key={job.id} text={job.brief} live={moment.phase === "brief"} />
        </section>
        <section className="hud-section" aria-label="Steps">
          <StepTrack job={job} moment={moment} winner={board.winner} minds={minds} />
        </section>
        <section className="hud-section" aria-label="Evidence">
          <h3 className="hud-label">
            Evidence <span className="hud-label__count">{evidence.length}</span>
          </h3>
          <EvidenceList items={evidence} network={network} onSelect={onSelect} />
        </section>
        {writing ? (
          <section className="hud-section" aria-label="The memo">
            <h3 className="hud-label">The memo</h3>
            {memo}
          </section>
        ) : null}
        {scored && job.memo === null ? <p className="hud-empty-line">No memo: {endText(job).toLowerCase()}.</p> : null}
        {board.scoreBp === null ? null : (
          <section className="hud-section" aria-label="The checker's score">
            <h3 className="hud-label">The checker</h3>
            <ScoreStamp scoreBp={board.scoreBp} notes={job.checkerNotes} isVoid={board.void} />
          </section>
        )}
      </div>
    </Panel>
  );
}

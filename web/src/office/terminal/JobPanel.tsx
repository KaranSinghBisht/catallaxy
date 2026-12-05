import { formatScore } from "../../lib/format";
import { decisionTone, familyName, passed } from "../hud/format";
import { momentRank, phaseRank, type Moment } from "../hud/moment";
import type { JobTimeline } from "../timeline/types";
import { amt, partyName, stamp } from "./format";
import type { LogLine, SettleRow, Stage } from "./job";
import { Delta, MindRef, Pane, TxLink, type Select } from "./parts";

/**
 * Pane 2: the job on the desk. Its brief, the path the minds have built so far (each step's winner, its bid
 * and whom the bid went to), what each step's tool found, the memo, the settlement, and the checker's score,
 * which is the largest figure on the screen.
 */

const END_REASON: Readonly<Record<string, string>> = {
  final_answer: "ended with a memo",
  step_limit: "hit the step limit",
  nobody_awake: "nobody wanted the next step",
};

/** One step of the path, in two lines: "S1 POWERS m76" over "0.2100 → HOUSE". An open step has no winner yet. */
function StageCell({ stage, onSelect }: { readonly stage: Stage; readonly onSelect: Select }) {
  const open = stage.winner === null;
  return (
    <li className={`term-stage term-stage--${stage.state}`}>
      <span className="term-stage__head">
        <span className="term-stage__name">
          S{stage.step} {open ? (stage.state === "asking" ? "ASKING" : "BIDDING") : (stage.role ?? "").toUpperCase()}
        </span>{" "}
        {stage.winner === null ? null : <MindRef id={stage.winner} onSelect={onSelect} />}
      </span>
      {stage.winner === null ? (
        <span className="term-stage__open">no winner yet</span>
      ) : (
        <span className="term-stage__bid">
          {amt(stage.bid ?? 0)} <span className="term-dim">→</span> {stage.paidTo === null ? "" : stage.paidTo === "house" ? partyName("house") : stage.paidTo}
        </span>
      )}
    </li>
  );
}

function Path({ stages, onSelect }: { readonly stages: readonly Stage[]; readonly onSelect: Select }) {
  if (stages.length === 0) return <p className="term-quiet">No step yet: the brief is on the desk.</p>;
  return (
    <ol className="term-path" aria-label="The path so far: each step's winner, its bid and whom it paid">
      {stages.map((stage) => (
        <StageCell key={stage.step} stage={stage} onSelect={onSelect} />
      ))}
    </ol>
  );
}

function Log({ lines, network, onSelect }: { readonly lines: readonly LogLine[]; readonly network: string; readonly onSelect: Select }) {
  if (lines.length === 0) return null;
  return (
    <ol className="term-log" aria-label="What each step's tool found">
      {lines.map((line) => (
        <li key={line.step} className={line.ok ? "" : "is-failed"}>
          <span className="term-dim">{stamp(line.at)}</span> <span className="term-dim">S{line.step}</span> <MindRef id={line.mind} onSelect={onSelect} />{" "}
          <span className="term-log__role">{line.role}</span> <span className={line.ok ? "term-up" : "term-down"}>{line.ok ? "OK" : "FAIL"}</span>{" "}
          <span className="term-log__text">{line.text}</span> <TxLink network={network} id={line.transaction} />
        </li>
      ))}
    </ol>
  );
}

function Memo({ job, onSelect }: { readonly job: JobTimeline; readonly onSelect: Select }) {
  const memo = job.memo;
  if (memo === null) return null;
  const tone = decisionTone(memo.decision);
  return (
    <section className="term-memo" aria-label="Memo">
      <p className="term-memo__head">
        <span className="term-label">MEMO</span> <MindRef id={memo.author} onSelect={onSelect} />{" "}
        <span className={`term-memo__decision${tone === "good" ? " term-up" : tone === "bad" ? " term-down" : ""}`}>{memo.decision.toUpperCase()}</span>
      </p>
      <p className="term-memo__text">{memo.text}</p>
    </section>
  );
}

function Settlement({ rows, network, onSelect }: { readonly rows: readonly SettleRow[]; readonly network: string; readonly onSelect: Select }) {
  return (
    <section className="term-settle" aria-label="Settlement">
      <p className="term-label">SETTLED ON HEDERA · NET = REWARD + BIDS</p>
      <ul className="term-settle__rows">
        {rows.map((row) => (
          <li key={row.mind}>
            <MindRef id={row.mind} onSelect={onSelect} /> <Delta value={row.net} />{" "}
            <span className="term-dim">
              ({amt(row.reward, { sign: true })} {amt(row.bids, { sign: true })})
            </span>{" "}
            <TxLink network={network} id={row.transaction} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The checker's score, shown from the moment the job is scored. */
function Score({ job, scored }: { readonly job: JobTimeline; readonly scored: boolean }) {
  const outcome = !scored ? "wait" : job.void ? "void" : passed(job.scoreBp) ? "pass" : "fail";
  const label = { wait: "NOT SCORED YET", void: "VOID", pass: "PASS", fail: "FAIL" }[outcome];
  return (
    <aside className={`term-score term-score--${outcome}`} aria-label="Checker's score">
      <span className="term-label">CHECKER</span>
      <span className="term-score__figure">{!scored ? "-.--" : job.void ? "VOID" : formatScore(job.scoreBp)}</span>
      <span className="term-score__verdict">{label}</span>
      {scored ? <span className="term-dim">{END_REASON[job.endReason] ?? job.endReason}</span> : null}
      {scored && job.void ? <span className="term-dim">every bid is undone</span> : null}
    </aside>
  );
}

function Notes({ notes }: { readonly notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="term-notes" aria-label="Checker's notes">
      {notes.map((note, index) => (
        <li key={index}>
          <span className="term-dim">CHK</span> {note}
        </li>
      ))}
    </ul>
  );
}

export interface JobPanelProps {
  readonly job: JobTimeline;
  readonly jobCount: number;
  readonly moment: Moment;
  readonly network: string;
  readonly stages: readonly Stage[];
  readonly log: readonly LogLine[];
  /** True once the reporter has begun the memo. */
  readonly memo: boolean;
  /** The settlement's rows once the job has settled, else null. */
  readonly settlement: readonly SettleRow[] | null;
  readonly onSelect: Select;
}

export function JobPanel({ job, jobCount, moment, network, stages, log, memo, settlement, onSelect }: JobPanelProps) {
  const scored = momentRank(moment) >= phaseRank(null, "score");
  return (
    <Pane
      n={2}
      title="JOB"
      className="term-job"
      meta={
        <>
          {job.id} · {job.family} {familyName(job.family).toUpperCase()} · {job.index + 1}/{jobCount}
        </>
      }
    >
      <div className="term-job__body">
        <div className="term-scroll term-job__main">
          <p className="term-brief">
            <span className="term-label">BRIEF</span> {job.brief}
          </p>
          <Path stages={stages} onSelect={onSelect} />
          <Log lines={log} network={network} onSelect={onSelect} />
          {memo ? <Memo job={job} onSelect={onSelect} /> : null}
          {scored ? <Notes notes={job.checkerNotes} /> : null}
          {settlement !== null && settlement.length > 0 ? <Settlement rows={settlement} network={network} onSelect={onSelect} /> : null}
        </div>
        <Score job={job} scored={scored} />
      </div>
    </Pane>
  );
}

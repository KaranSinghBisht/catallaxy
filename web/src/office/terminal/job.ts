import { thoughtOrder, type Said } from "../hud/feed";
import { momentRank, pastSteps, phaseRank, type Moment } from "../hud/moment";
import { rewards } from "../timeline/flows";
import type { BoardNow } from "../timeline/now";
import type { JobTimeline, MindId, MindInfo, Seconds, StepTimeline } from "../timeline/types";

/**
 * What the terminal's job, auction and wire panels show at a moment of a job. Like the floor, they never
 * show what has not happened yet: a step's winner appears when the gavel falls, its evidence half way
 * through its action, the settlement when the job settles.
 */

type Minds = ReadonlyMap<MindId, MindInfo>;

/** How far a step has got: minds are being asked, they are bidding, one has won, it is acting, it is done. */
export type StageState = "asking" | "bidding" | "won" | "acting" | "done";

/** One step of the job's path: who won it, with what bid, and whom the bid went to. */
export interface Stage {
  readonly step: number;
  readonly state: StageState;
  /** The winner's role, which names the stage; null until the gavel falls. */
  readonly role: string | null;
  readonly winner: MindId | null;
  readonly bid: number | null;
  readonly paidTo: MindId | "house" | null;
  /** The step whose memo ended the job. */
  readonly final: boolean;
}

function stageState(index: number, moment: Moment): StageState | null {
  if (pastSteps(moment)) return "done";
  if (moment.stepIndex === null || index > moment.stepIndex) return null;
  if (index < moment.stepIndex) return "done";
  if (moment.phase === "wake") return "asking";
  if (moment.phase === "bid") return moment.beat === 1 ? "won" : "bidding";
  return "acting";
}

/** The job's path so far, one stage per step begun. */
export function pipelineAt(job: JobTimeline, moment: Moment, minds: Minds): Stage[] {
  return job.steps.flatMap((step, index): Stage[] => {
    const state = stageState(index, moment);
    if (state === null) return [];
    const known = state !== "asking" && state !== "bidding";
    return [
      {
        step: step.step,
        state,
        role: known ? (minds.get(step.winner)?.role ?? "unknown") : null,
        winner: known ? step.winner : null,
        bid: known ? step.amount : null,
        paidTo: known ? step.paidTo : null,
        final: step.final,
      },
    ];
  });
}

/** One line of the job's log: what a step's tool found, when, and the transaction it sent if it sent one. */
export interface LogLine {
  readonly step: number;
  readonly at: Seconds;
  readonly mind: MindId;
  readonly role: string;
  readonly ok: boolean;
  readonly text: string;
  readonly transaction: string | null;
}

/** The evidence on the board, as log lines. The reporter's own line says it filed the memo, which is shown apart. */
export function logLines(job: JobTimeline, board: BoardNow): LogLine[] {
  const shown = new Set(board.evidence);
  return job.steps.flatMap((step): LogLine[] => {
    const evidence = step.evidence;
    if (evidence === null || !shown.has(evidence)) return [];
    const memo = step.final && job.memo !== null && job.memo.author === evidence.mind;
    const text = memo ? `filed the memo: ${job.memo?.decision ?? ""}` : evidence.summary;
    return [{ step: step.step, at: step.phases.act, mind: evidence.mind, role: evidence.role, ok: evidence.ok, text, transaction: evidence.transaction }];
  });
}

/** Whether the reporter has begun the memo at this moment. */
export function memoBegun(job: JobTimeline, moment: Moment): boolean {
  const final = job.steps.findIndex((step) => step.final);
  return job.memo !== null && final >= 0 && momentRank(moment) >= phaseRank(final, "act");
}

/** One mind's settlement: the net its Hedera transfer carried, and how that splits into reward and bids. */
export interface SettleRow {
  readonly mind: MindId;
  readonly net: number;
  /** Its share of the client's reward (negative when it paid the client). */
  readonly reward: number;
  /** Bids received less bids paid during the job. */
  readonly bids: number;
  readonly transaction: string | null;
}

/** The job's settlement, largest net first; empty for a void job, whose bids are undone instead. */
export function settlementRows(job: JobTimeline): SettleRow[] {
  if (job.void) return [];
  const reward = rewards(job);
  const net = new Map(job.payouts.map((payout) => [payout.mind, payout.amount]));
  return [...new Set([...net.keys(), ...reward.keys()])]
    .map((mind): SettleRow => {
      const settled = net.get(mind) ?? 0;
      const share = reward.get(mind) ?? 0;
      return { mind, net: settled, reward: share, bids: settled - share, transaction: job.txOf?.settle[mind] ?? null };
    })
    .filter((row) => row.net !== 0 || row.reward !== 0)
    .sort((a, b) => b.net - a.net || a.mind.localeCompare(b.mind, "en", { numeric: true }));
}

export const settled = (moment: Moment): boolean => momentRank(moment) >= phaseRank(null, "settle");

/** One order in a step's book. */
export interface BookRow {
  readonly mind: MindId;
  readonly role: string;
  readonly amount: number;
  /** Its bid as a share of the highest, for the depth bar. */
  readonly depth: number;
  readonly won: boolean;
}

export interface Book {
  readonly step: number;
  readonly asked: number;
  readonly wanting: number;
  /** open: the bids are not up yet. bidding: up, no winner. closed: the gavel has fallen. */
  readonly state: "open" | "bidding" | "closed";
  readonly rows: readonly BookRow[];
}

/** How far the step at `index` has got at this moment; null when it has not begun. */
function bookState(index: number, moment: Moment): Book["state"] | null {
  const stage = stageState(index, moment);
  if (stage === null) return null;
  return stage === "asking" ? "open" : stage === "bidding" ? "bidding" : "closed";
}

/** A step's book: every bid, highest first, the winner first among equals, as the floor's board orders them. */
export function bookAt(job: JobTimeline, index: number, moment: Moment, minds: Minds): Book | null {
  const step = job.steps[index];
  const state = bookState(index, moment);
  if (step === undefined || state === null) return null;
  const top = Math.max(1, ...Object.values(step.bids));
  const rows =
    state === "open"
      ? []
      : Object.entries(step.bids)
          .map(([mind, amount]): BookRow => ({ mind, role: minds.get(mind)?.role ?? "unknown", amount, depth: amount / top, won: state === "closed" && mind === step.winner }))
          .sort((a, b) => b.amount - a.amount || (a.mind === step.winner ? -1 : b.mind === step.winner ? 1 : a.mind.localeCompare(b.mind, "en", { numeric: true })));
  return { step: step.step, asked: step.asked.length, wanting: step.awake.length, state, rows };
}

/** The step the auction shows when the viewer has not picked one: the one being played, else the job's last begun. */
export function liveStep(job: JobTimeline, moment: Moment): number | null {
  if (moment.stepIndex !== null) return moment.stepIndex;
  return pastSteps(moment) && job.steps.length > 0 ? job.steps.length - 1 : null;
}

/** One asked mind on the wire: what it answered, and its thought when the run recorded one. */
export interface WireLine {
  readonly mind: MindId;
  readonly role: string;
  readonly said: Said;
  readonly thought: string | null;
}

export interface Wire {
  /** True when the run recorded the minds' thoughts for this step. */
  readonly recorded: boolean;
  /** The minds that said yes, then (with thoughts only) those that said no. */
  readonly lines: readonly WireLine[];
  /** Without thoughts, the minds that said no are only counted and listed. */
  readonly passed: readonly MindId[];
  /** Nobody was asked: the job's last allowed step, where only reporters may bid. */
  readonly reportersOnly: boolean;
}

function thoughtLines(step: StepTimeline, minds: Minds): WireLine[] {
  const role = (mind: MindId): string => minds.get(mind)?.role ?? "unknown";
  // `thoughtOrder` puts the minds that said no first, for a feed read bottom-up; a wire is read top-down.
  const ordered = thoughtOrder(step);
  return [...ordered.filter((line) => line.said === "yes"), ...ordered.filter((line) => line.said === "no")].map((line) => ({
    mind: line.mind,
    role: role(line.mind),
    said: line.said,
    thought: line.text,
  }));
}

/** What a step's asked minds answered. A run without thoughts still records who was asked and who said yes. */
export function wireOf(step: StepTimeline, minds: Minds): Wire {
  const recorded = Object.keys(step.thoughts).length > 0;
  const reportersOnly = step.asked.length === 0;
  if (recorded) return { recorded, lines: thoughtLines(step, minds), passed: [], reportersOnly };
  const awake = new Set(step.awake);
  const lines = step.awake.map((mind): WireLine => ({ mind, role: minds.get(mind)?.role ?? "unknown", said: "yes", thought: null }));
  return { recorded, lines, passed: step.asked.filter((mind) => !awake.has(mind)), reportersOnly };
}

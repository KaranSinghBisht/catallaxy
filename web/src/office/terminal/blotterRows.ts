import { wealthAt } from "../hud/race";
import { indexTimeline } from "../timeline/index";
import { jobIndexAt } from "../timeline/locate";
import type { MindNow, Phase } from "../timeline/now";
import { stateAt } from "../timeline/stateAt";
import type { MindId, Seconds, Timeline } from "../timeline/types";

/**
 * The blotter: one row per mind on the floor at an instant, richest first. Everything comes from `stateAt`,
 * so the rows agree with the 3D floor: a mind's wealth moves when a coin lands on it, not before.
 */

export type RowState = "idle" | "asked" | "wants" | "won" | "acting" | "paid" | "pays" | "bankrupt" | "born";

export const STATE_LABEL: Readonly<Record<RowState, string>> = {
  idle: "",
  asked: "asked",
  wants: "wants it",
  won: "won",
  acting: "acting",
  paid: "paid",
  pays: "pays",
  bankrupt: "bankrupt",
  born: "born",
};

export interface BlotterRow {
  readonly id: MindId;
  readonly role: string;
  readonly wealth: number;
  /** Its wealth now less its wealth when the job began; null for a mind born in this job. */
  readonly change: number | null;
  /** Its bid for the step being played, once the bids are up. */
  readonly bid: number | null;
  readonly state: RowState;
  /** Its wealth after each of the last few jobs and now, oldest first, for the sparkline. */
  readonly spark: readonly number[];
}

/** How many jobs back the sparkline looks. */
export const SPARK_JOBS = 8;

const AFTER_STEPS: ReadonlySet<Phase> = new Set(["score", "settle", "rent", "lifecycle"]);

function stateOf(mind: MindNow, phase: Phase, dying: boolean): RowState {
  if (dying && AFTER_STEPS.has(phase)) return "bankrupt";
  switch (mind.pose) {
    case "thinking":
      return "asked";
    case "bidding":
      return mind.bubble?.kind === "bid" && mind.bubble.won ? "won" : "wants";
    case "acting":
    case "writing":
      return "acting";
    case "leaving":
      return "bankrupt";
    case "arriving":
      return "born";
    default:
      if (mind.bubble?.kind === "paid") return mind.bubble.amount > 0 ? "paid" : "pays";
      return "idle";
  }
}

/** A mind's wealth after each of the last `jobs` jobs done before this one (those it was alive for), then now. */
export function sparkOf(timeline: Timeline, mind: MindId, jobIndex: number, now: number, jobs = SPARK_JOBS): number[] {
  const out: number[] = [];
  for (let done = Math.max(0, jobIndex - jobs + 1); done <= jobIndex; done += 1) {
    const wealth = wealthAt(timeline, mind, done);
    if (wealth !== undefined) out.push(wealth);
  }
  return [...out, now];
}

/** The sparkline as an SVG polyline's points, scaled to the row's own lowest and highest value. */
export function sparkPoints(values: readonly number[], width: number, height: number): string {
  if (values.length === 0) return "";
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const stepX = values.length > 1 ? width / (values.length - 1) : 0;
  return values
    .map((value, index) => {
      const y = span === 0 ? height / 2 : height - 1 - ((value - low) / span) * (height - 2);
      return `${(index * stepX).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function blotterRows(timeline: Timeline, t: Seconds): BlotterRow[] {
  const floor = stateAt(timeline, t);
  const index = indexTimeline(timeline);
  const job = index.jobs[floor.board.jobIndex];
  const bids = new Map(floor.board.bids.map((bid) => [bid.mind, bid.amount]));
  return floor.minds
    .map((mind): BlotterRow => {
      const before = job?.before[mind.id];
      return {
        id: mind.id,
        role: index.minds.get(mind.id)?.role ?? "unknown",
        wealth: mind.wealth,
        change: before === undefined ? null : mind.wealth - before,
        bid: bids.get(mind.id) ?? null,
        state: stateOf(mind, floor.board.phase, job?.dying.has(mind.id) ?? false),
        spark: sparkOf(timeline, mind.id, floor.board.jobIndex, mind.wealth),
      };
    })
    .sort((a, b) => b.wealth - a.wealth || a.id.localeCompare(b.id, "en", { numeric: true }));
}

/**
 * How many of the current job's coins have landed by t. Wealth changes only when this does, so a table
 * that selects it from the clock re-renders on each payment and never in between.
 */
export function landedAt(timeline: Timeline, t: Seconds): number {
  const coins = indexTimeline(timeline).jobs[jobIndexAt(timeline, t)]?.coins ?? [];
  let landed = 0;
  for (const coin of coins) if (coin.end <= t) landed += 1;
  return landed;
}

/** The desk's figures for the blotter's header: who is on the floor and what they hold between them. */
export function deskTotals(rows: readonly BlotterRow[]): { readonly minds: number; readonly wealth: number; readonly change: number } {
  return {
    minds: rows.length,
    wealth: rows.reduce((sum, row) => sum + row.wealth, 0),
    change: rows.reduce((sum, row) => sum + (row.change ?? 0), 0),
  };
}

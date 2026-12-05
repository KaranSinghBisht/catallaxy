import { mindActions } from "../hud/stats";
import type { MindId, Seconds, Timeline } from "../timeline/types";
import { tapeAt, type TapeRow } from "./tapeLines";

/** A mind's own account of the run so far, for its page: what it won, and where its money came from and went. */

export interface Ledger {
  /** Its shares of clients' rewards, less what it paid back to clients on failed jobs. */
  readonly rewards: number;
  /** Bids paid to it by the winners of the steps after its own. */
  readonly bidsIn: number;
  /** Bids it paid to win steps. */
  readonly bidsOut: number;
  readonly rent: number;
  /** Wealth it was born with, less wealth it gave its children. */
  readonly seed: number;
  /** Everything above, signed and summed: its wealth now less its wealth at the run's start. */
  readonly net: number;
}

/** Adds up one mind's side of the tape. A void job's refunds cancel its bids, so they leave no trace here. */
export function ledgerOf(rows: readonly TapeRow[], mind: MindId): Ledger {
  let rewards = 0;
  let bidsIn = 0;
  let bidsOut = 0;
  let rent = 0;
  let seed = 0;
  for (const row of rows) {
    if (row.amount === null || (row.to !== mind && row.from !== mind)) continue;
    const received = row.to === mind;
    const signed = received ? row.amount : -row.amount;
    if (row.kind === "reward" || row.kind === "penalty") rewards += signed;
    else if (row.kind === "rent") rent -= signed;
    else if (row.kind === "seed") seed += signed;
    else if (row.kind === "bid" && received) bidsIn += row.amount;
    else if (row.kind === "bid") bidsOut += row.amount;
    // A refund gives a bid back: it takes from what the payer paid and from what the payee was paid.
    else if (received) bidsOut -= row.amount;
    else bidsIn -= row.amount;
  }
  return { rewards, bidsIn, bidsOut, rent, seed, net: rewards + bidsIn - bidsOut - rent + seed };
}

export interface MindRecord {
  readonly ledger: Ledger;
  /** Its side of the tape up to now, newest first. */
  readonly tape: readonly TapeRow[];
  readonly stepsWon: number;
  readonly stepsFailed: number;
  readonly memos: number;
  /** Jobs whose settlement paid it something. */
  readonly jobsPaid: number;
}

const EVERY_LINE = Number.MAX_SAFE_INTEGER;

/** The mind's record at an instant: only what has happened by then counts. */
export function mindRecord(timeline: Timeline, mind: MindId, t: Seconds): MindRecord {
  const tape = tapeAt(timeline, t, { mind, cap: EVERY_LINE });
  const actions = mindActions(timeline, mind).filter((action) => action.at <= t);
  const paidJobs = new Set(tape.filter((row) => row.kind === "reward" && row.to === mind).map((row) => row.job));
  return {
    ledger: ledgerOf(tape, mind),
    tape,
    stepsWon: actions.length,
    stepsFailed: actions.filter((action) => !action.ok).length,
    memos: actions.filter((action) => action.memo).length,
    jobsPaid: paidJobs.size,
  };
}

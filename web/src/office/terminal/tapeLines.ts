import { birthReason } from "../hud/format";
import type { CoinPlan } from "../timeline/flows";
import { indexTimeline } from "../timeline/index";
import { jobIndexAt } from "../timeline/locate";
import type { JobTimeline, MindId, Party, Seconds, Timeline } from "../timeline/types";
import { isMind } from "./format";

/**
 * The tape: every payment of the run in the order it lands, as time and sales, with the bankruptcies and
 * births between them. Payments are the floor's coins (timeline/flows.ts): each winner's bid to the mind
 * before it, the client's reward (or the minds' payment back to it), rent, and a newborn's first wealth.
 * On Hedera a job settles as one transfer per mind carrying its net, so a bid's link is the settlement
 * that netted it, and exists only once the job has settled.
 */

export type TapeKind = "bid" | "reward" | "penalty" | "refund" | "rent" | "seed" | "bankrupt" | "born";

export const KIND_LABEL: Readonly<Record<TapeKind, string>> = {
  bid: "BID",
  reward: "REWARD",
  penalty: "PENALTY",
  refund: "REFUND",
  rent: "RENT",
  seed: "SEED",
  bankrupt: "BANKRUPT",
  born: "BORN",
};

export interface TapeLine {
  readonly key: string;
  /** When it prints: a payment when its coin lands, a bankruptcy or birth when the job's lifecycle begins. */
  readonly at: Seconds;
  /** Index of its job. */
  readonly job: number;
  readonly kind: TapeKind;
  readonly from: Party | null;
  readonly to: Party | null;
  /** Tinybars, always positive; null for a bankruptcy or a birth. */
  readonly amount: number | null;
  /** The mind a bankruptcy or birth is about. */
  readonly mind: MindId | null;
  /** A bankruptcy's or birth's words. */
  readonly note: string | null;
  readonly transaction: string | null;
  /** From when the transaction exists; before it the payment is owed, not yet sent. */
  readonly settlesAt: Seconds;
}

/** Where a payment stands on Hedera at the instant shown. */
export type TapeStatus = "settled" | "pending" | "none";

export interface TapeRow extends TapeLine {
  readonly status: TapeStatus;
}

export const TAPE_CAP = 160;

function kindOf(coin: CoinPlan): TapeKind {
  const tag = coin.id.split(":")[1];
  if (tag === "bid") return "bid";
  if (tag === "undo") return "refund";
  if (tag === "rent") return "rent";
  if (tag === "born") return "seed";
  return coin.from === "client" ? "reward" : "penalty";
}

function payment(job: JobTimeline, coin: CoinPlan): TapeLine {
  const kind = kindOf(coin);
  return {
    key: coin.id,
    at: coin.end,
    job: job.index,
    kind,
    from: coin.from,
    to: coin.to,
    amount: coin.amount,
    mind: null,
    note: null,
    transaction: coin.transaction,
    settlesAt: kind === "bid" ? job.phases.settle : coin.start,
  };
}

function lifecycle(timeline: Timeline, job: JobTimeline): TapeLine[] {
  const minds = indexTimeline(timeline).minds;
  const line = (kind: "bankrupt" | "born", mind: MindId, note: string): TapeLine => ({
    // Not `${job.id}:born:${mind}`: that is the id of the coin that carries a newborn's first wealth.
    key: `${job.id}:life:${kind}:${mind}`,
    at: job.phases.lifecycle,
    job: job.index,
    kind,
    from: null,
    to: null,
    amount: null,
    mind,
    note,
    transaction: null,
    settlesAt: job.phases.lifecycle,
  });
  const deaths = job.deaths.map((death) => {
    const named = (minds.get(death.mind)?.ensName ?? null) !== null;
    const ens = named ? " · its ENS record now reads bankrupt" : "";
    return line("bankrupt", death.mind, `${death.cause === "rent" ? "on rent day" : "in the job, which is void"}${ens}`);
  });
  const births = job.births.map((birth) => {
    const origin = birth.parent === null ? "seeded fresh" : `from ${birth.parent} (${birth.method})`;
    const name = minds.get(birth.mind)?.ensName ?? null;
    return line("born", birth.mind, `${origin}, ${birthReason(birth.reason)}${name === null ? "" : ` · named ${name}`}`);
  });
  return [...deaths, ...births];
}

const cache = new WeakMap<Timeline, Map<number, readonly TapeLine[]>>();

/** One job's lines, in the order they print. */
export function jobTape(timeline: Timeline, jobIndex: number): readonly TapeLine[] {
  const known = cache.get(timeline) ?? new Map<number, readonly TapeLine[]>();
  cache.set(timeline, known);
  const built = known.get(jobIndex);
  if (built !== undefined) return built;
  const job = timeline.jobs[jobIndex];
  const coins = indexTimeline(timeline).jobs[jobIndex]?.coins ?? [];
  const lines = job === undefined ? [] : [...coins.map((coin) => payment(job, coin)), ...lifecycle(timeline, job)].sort((a, b) => a.at - b.at);
  known.set(jobIndex, lines);
  return lines;
}

const statusAt = (line: TapeLine, t: Seconds): TapeStatus => (line.transaction === null ? "none" : t >= line.settlesAt ? "settled" : "pending");

/** The tape at an instant: what has printed by then, newest first, at most `cap` lines, optionally one mind's only. */
export function tapeAt(timeline: Timeline, t: Seconds, options: { readonly cap?: number; readonly mind?: MindId } = {}): TapeRow[] {
  const cap = options.cap ?? TAPE_CAP;
  const about = options.mind;
  const out: TapeRow[] = [];
  for (let index = jobIndexAt(timeline, t); index >= 0 && out.length < cap; index -= 1) {
    const lines = jobTape(timeline, index);
    for (let position = lines.length - 1; position >= 0 && out.length < cap; position -= 1) {
      const line = lines[position];
      if (line === undefined || line.at > t) continue;
      if (about !== undefined && line.from !== about && line.to !== about && line.mind !== about) continue;
      out.push({ ...line, status: statusAt(line, t) });
    }
  }
  return out;
}

/** One item of the ticker: a mind and what just happened to its wealth, or to the mind itself. */
export interface Tick {
  readonly key: string;
  readonly mind: MindId;
  /** Signed tinybars for a payment; null for a bankruptcy or a birth. */
  readonly delta: number | null;
  readonly kind: TapeKind;
}

/** A payment moves two parties; the ticker shows each mind's side of it. */
function ticksOf(row: TapeRow): Tick[] {
  if (row.amount === null) return row.mind === null ? [] : [{ key: row.key, mind: row.mind, delta: null, kind: row.kind }];
  const out: Tick[] = [];
  if (isMind(row.to)) out.push({ key: `${row.key}:to`, mind: row.to, delta: row.amount, kind: row.kind });
  if (isMind(row.from)) out.push({ key: `${row.key}:from`, mind: row.from, delta: -row.amount, kind: row.kind });
  return out;
}

export const TICKER_ITEMS = 18;

/** The ticker at an instant: the latest moves, newest first. */
export function ticksAt(timeline: Timeline, t: Seconds, count = TICKER_ITEMS): Tick[] {
  return tapeAt(timeline, t, { cap: count }).flatMap(ticksOf).slice(0, count);
}

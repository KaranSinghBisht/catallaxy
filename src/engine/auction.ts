import type { EngineConfig } from "./config";
import { tieBreakKey } from "./rng";
import type { Mind, MindId } from "./types";

/**
 * One auction: the eligible minds bid for the right to take the next action.
 *
 * Bids are never chosen by the minds. A mind gets its bid the first time it is eligible (the
 * "novice" rule) and, in the paper's scheme, keeps it for life. The paper's bid study found that
 * bids chosen by the model, or bids that adapt, do worse.
 */

export interface AuctionOutcome {
  /** What each eligible mind bid in this auction. */
  readonly bids: Readonly<Record<MindId, number>>;
  /** Bids to store on minds that had none before this auction. */
  readonly newBids: Readonly<Record<MindId, number>>;
  readonly winner: MindId;
}

export interface AuctionInput {
  readonly jobId: string;
  readonly step: number;
  readonly eligible: readonly Mind[];
  readonly config: EngineConfig;
  /** Test mode: nobody gets a bid. A mind that never earned one bids zero, as in the released code. */
  readonly frozen?: boolean;
}

function highestVeteranBid(eligible: readonly Mind[], config: EngineConfig): number {
  const veteranBids = eligible.flatMap((mind) => (mind.bid === null ? [] : [mind.bid]));
  return veteranBids.length > 0 ? Math.max(...veteranBids) : config.baseBid;
}

/**
 * `max_plus_eps`: every novice eligible in this auction bids the highest eligible veteran bid plus
 * epsilon (the base bid plus epsilon if no veteran is eligible), and keeps that bid.
 * `fixed`: a novice bids base + epsilon once; after that it bids the base bid like every veteran.
 */
export function bidsFor(
  eligible: readonly Mind[],
  config: EngineConfig,
): Pick<AuctionOutcome, "bids" | "newBids"> {
  const bids: Record<MindId, number> = {};
  const newBids: Record<MindId, number> = {};
  const entry = highestVeteranBid(eligible, config) + config.epsilon;
  for (const mind of eligible) {
    if (config.bidScheme === "fixed") {
      bids[mind.id] = mind.bid === null ? config.baseBid + config.epsilon : config.baseBid;
      if (mind.bid === null) newBids[mind.id] = config.baseBid;
    } else if (mind.bid === null) {
      bids[mind.id] = entry;
      newBids[mind.id] = entry;
    } else {
      bids[mind.id] = mind.bid;
    }
  }
  return { bids, newBids };
}

/** The highest bid wins; a tie goes to the smallest hash of (job, step, mind). */
export function pickWinner(jobId: string, step: number, bids: Readonly<Record<MindId, number>>): MindId {
  const entries = Object.entries(bids);
  const top = Math.max(...entries.map(([, bid]) => bid));
  const tied = entries.filter(([, bid]) => bid === top).map(([id]) => id);
  const keys = new Map(tied.map((id) => [id, tieBreakKey(jobId, step, id)]));
  const keyOf = (id: MindId): string => keys.get(id) ?? "";
  // Plain code-unit order, which is the same on every machine (a locale-aware comparison need not be).
  const ordered = [...tied].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0));
  const winner = ordered[0];
  if (winner === undefined) throw new Error("an auction needs at least one bidder");
  return winner;
}

/** Test mode: existing bids only; a mind without one bids zero, so it acts only if no veteran wants to. */
export function frozenBids(eligible: readonly Mind[]): Pick<AuctionOutcome, "bids" | "newBids"> {
  const bids: Record<MindId, number> = {};
  for (const mind of eligible) bids[mind.id] = mind.bid ?? 0;
  return { bids, newBids: {} };
}

/** Returns `null` when nobody is eligible. */
export function runAuction(input: AuctionInput): AuctionOutcome | null {
  if (input.eligible.length === 0) return null;
  const { bids, newBids } = input.frozen === true ? frozenBids(input.eligible) : bidsFor(input.eligible, input.config);
  return { bids, newBids, winner: pickWinner(input.jobId, input.step, bids) };
}

/** Stores new bids on the minds that received them. */
export function withNewBids(minds: readonly Mind[], newBids: Readonly<Record<MindId, number>>): Mind[] {
  return minds.map((mind) => {
    const bid = newBids[mind.id];
    return bid === undefined ? mind : { ...mind, bid };
  });
}

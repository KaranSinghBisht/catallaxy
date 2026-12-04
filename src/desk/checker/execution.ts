import type { Verdict } from "../../engine/ports";
import type { Memo } from "../types";
import { fillBp, minimumOutEnforces, venueOf, type TradeSummary } from "./trade";

/**
 * Family B's score. Nothing without a memo and a trade of the size asked for. Otherwise 0.7 for
 * the fill against the best quote (nothing if it misses the brief's slippage limit, which is what
 * the worse venue looks like), 0.1 for a minimum output that enforces that limit, and 0.2 for a
 * memo that reports the venue and the amount received correctly.
 */

const FILL_BP = 7_000;
const MINIMUM_OUT_BP = 1_000;
const VENUE_BP = 1_000;
const AMOUNT_BP = 1_000;

export interface ExecutionCase {
  readonly sizeTinybars: bigint;
  readonly maxSlippageBp: number;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
}

const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note] });

export function scoreExecution(run: ExecutionCase): Verdict {
  const { memo, trade } = run;
  if (memo === null) return zero("no memo was filed");
  if (trade === null) return zero("no trade was made");
  if (trade.hbarIn !== run.sizeTinybars) return zero("the trade is not the size the brief asked for");

  const fill = Math.floor((fillBp(trade, run.sizeTinybars, run.maxSlippageBp) * FILL_BP) / 10_000);
  const minimumOut = minimumOutEnforces(trade, run.maxSlippageBp) ? MINIMUM_OUT_BP : 0;
  const venue = memo.venue !== null && memo.venue === venueOf(trade) ? VENUE_BP : 0;
  const amount = memo.tokens_out === String(trade.tokensOut) ? AMOUNT_BP : 0;
  const received = `received ${trade.tokensOut} against a best quote of ${trade.bestOut}`;
  return {
    scoreBp: fill + minimumOut + venue + amount,
    notes: [`fill ${fill}/${FILL_BP}`, `minimum output ${minimumOut}/${MINIMUM_OUT_BP}`, `memo numbers ${venue + amount}/${VENUE_BP + AMOUNT_BP}`, received],
  };
}

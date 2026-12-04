import { pick, shuffled, type Rng } from "../engine/rng";
import { bestPlan, freezeChecks, type Candidate } from "./place";
import type { DeskJob, PlaceRule, Snapshot } from "./types";

/**
 * Drafts placements (family C): a sum of HBAR to place among the pools DeFiLlama tracked on Hedera at
 * a recorded moment, under conditions drawn at random. A draw is kept only if its conditions change
 * the answer (a desk that ignored them would pick other pools), some allowed pool earns something,
 * no pool's TVL sits close to the brief's floor, and the freeze-key checks fit in a job's steps.
 */

/** The pools DeFiLlama tracked on Hedera at one recorded moment, with their figures and frozen tokens. */
export interface PlaceMoment {
  readonly snapshot: Snapshot;
  readonly candidates: readonly Candidate[];
}

/** WHBAR on mainnet: a placement's `token`, standing for the HBAR being placed. */
export const WHBAR_MAINNET = "0.0.1456986";

const TVL_FLOORS = [10_000, 25_000, 50_000, 100_000, 250_000];
const POOL_CAPS = [25, 34, 40, 50, 60];
const CASH_FLOORS = [10, 20, 25, 30, 50];
const CASH_HBAR = [100, 150, 200, 250, 300, 500];
/** A job has 8 steps: one for the yields, one for the memo, and at most this many freeze-key checks. */
const MAX_FREEZE_CHECKS = 4;
/** No pool's TVL may lie within this share of the brief's floor. */
const TVL_MARGIN = 0.05;
const ATTEMPTS = 400;

function drawRule(rng: Rng): PlaceRule {
  return {
    minTvlUsd: rng.next() < 0.5 ? pick(TVL_FLOORS, rng) : null,
    noFreeze: rng.next() < 0.5,
    feesOnly: rng.next() < 0.4,
    singleOnly: rng.next() < 0.12,
    maxPoolPct: rng.next() < 0.6 ? pick(POOL_CAPS, rng) : null,
    minCashPct: rng.next() < 0.35 ? pick(CASH_FLOORS, rng) : null,
  };
}

const poolsOf = (candidates: readonly Candidate[], rule: PlaceRule): string =>
  bestPlan(candidates, rule)
    .parts.map((part) => part.pool)
    .filter((pool) => pool !== "cash")
    .join(",");

/** Why a drawn rule is not kept, or null if it is. */
export function placeRuleProblem(candidates: readonly Candidate[], rule: PlaceRule): string | null {
  const best = bestPlan(candidates, rule);
  if (best.yieldPct <= 0) return "no allowed pool earns anything";
  const unfiltered: PlaceRule = { ...rule, minTvlUsd: null, noFreeze: false, feesOnly: false, singleOnly: false };
  if (poolsOf(candidates, unfiltered) === poolsOf(candidates, rule)) return "its conditions do not change the answer";
  const floor = rule.minTvlUsd;
  if (floor !== null && candidates.some((candidate) => Math.abs(candidate.figures.tvlUsd - floor) < floor * TVL_MARGIN)) return "a pool's TVL is close to the floor";
  if (freezeChecks(candidates, rule).length > MAX_FREEZE_CHECKS) return "too many freeze-key checks";
  return null;
}

const usd = (value: number): string => `$${value.toLocaleString("en-US")}`;

const OPENINGS = [
  (cash: number) => `Put ${cash} HBAR to work for a month, in pools from the desk's list.`,
  (cash: number) => `We have ${cash} HBAR idle. Place it for yield in pools from the desk's list.`,
  (cash: number) => `Find the best yield for ${cash} HBAR among the pools on the desk's list.`,
];
const ENDINGS = ["Give the split in whole percent, by pool ID.", "Answer with the split in whole percent; keep any rest as cash."];

/** The brief's conditions in words, in a random order. */
function conditions(rule: PlaceRule, rng: Rng): string[] {
  const out: string[] = [];
  if (rule.noFreeze) out.push(pick(["Nothing the issuer can freeze: no pool holding a token with a freeze key.", "Avoid any pool with a token whose issuer can freeze holders."], rng));
  if (rule.minTvlUsd !== null) out.push(pick([`Only pools holding at least ${usd(rule.minTvlUsd)}.`, `Skip any pool with less than ${usd(rule.minTvlUsd)} locked.`], rng));
  if (rule.singleOnly) out.push(pick(["No impermanent loss: single-token pools only.", "Only pools that hold one token, so nothing is lost to impermanent loss."], rng));
  if (rule.feesOnly) out.push(pick(["Count only yield paid in trading fees or interest, not reward tokens.", "Reward tokens do not count: judge pools by their fee yield alone."], rng));
  if (rule.maxPoolPct !== null) out.push(pick([`No more than ${rule.maxPoolPct}% in any one pool.`, `Put at most ${rule.maxPoolPct}% in a single pool.`], rng));
  if (rule.minCashPct !== null) out.push(pick([`Keep at least ${rule.minCashPct}% as cash.`, `Leave ${rule.minCashPct}% or more unplaced, as cash.`], rng));
  return shuffled(out, rng);
}

export function placeBrief(cashHbar: number, rule: PlaceRule, rng: Rng): string {
  return [pick(OPENINGS, rng)(cashHbar), ...conditions(rule, rng), pick(ENDINGS, rng), "Do not trade."].join(" ");
}

/** A placement at one of the moments, with conditions no earlier job used there, or null if none fits. */
export function draftPlacement(moments: readonly PlaceMoment[], id: string, taken: Set<string>, rng: Rng): DeskJob | null {
  if (moments.length === 0) return null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const moment = pick(moments, rng);
    const rule = drawRule(rng);
    const key = `${moment.snapshot.block}:${JSON.stringify(rule)}`;
    if (taken.has(key) || placeRuleProblem(moment.candidates, rule) !== null) continue;
    taken.add(key);
    const cashHbar = pick(CASH_HBAR, rng);
    return {
      id,
      family: "C",
      brief: placeBrief(cashHbar, rule, rng),
      token: WHBAR_MAINNET,
      tradeHbar: 1,
      network: "mainnet",
      snapshot: moment.snapshot,
      cashHbar,
      pools: moment.candidates.map((candidate) => candidate.listing),
      rule,
    };
  }
  return null;
}

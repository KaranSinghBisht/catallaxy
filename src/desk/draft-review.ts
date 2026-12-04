import { pick, shuffled, type Rng } from "../engine/rng";
import { sellCapacity } from "./checker/capacity";
import type { PastTime, PoolHistory } from "./pool-history";
import { hbarDrain, pctOf, priceDrop, reservesOf, reviewTruth, type Reserves, type ReviewDecision } from "./review";
import type { TokenProfile } from "./scout";
import type { DeskJob, ReviewRule, Snapshot } from "./types";

/**
 * Drafts position reviews (family D) from a token's recorded pool history. Each brief states its
 * limits; the drafter picks them so the verdict is the one asked for and every number sits at least
 * MARGIN points from its limit, so a slightly different read cannot flip the answer.
 */

const DROP_LIMITS = [10, 15, 20, 25, 30, 40, 50, 60];
const DRAIN_LIMITS = [10, 15, 20, 25, 30, 40, 50];
const IMPACT_LIMITS = [1, 2, 3, 5, 10];
/** Percentage points between a pool's change and a limit. */
const MARGIN = 3;

export interface ReviewSource {
  readonly times: readonly PastTime[];
  readonly pools: PoolHistory;
}

/** Pool histories by candidate: network, token and the scout's block. */
export type HistoryBook = ReadonlyMap<string, ReviewSource>;
export const historyKey = (network: string, token: string, block: number): string => `${network}:${token}:${block}`;

type State = "broken" | "kept";
interface Plan {
  readonly drop: State | null;
  readonly drain: State | null;
  readonly impact: State | null;
}

const limitsFor = (value: number, limits: readonly number[], state: State): number[] =>
  limits.filter((limit) => (state === "broken" ? limit <= value - MARGIN : limit >= value + MARGIN));

/** Which conditions the brief states, and whether each is broken, so the verdict is `target`. */
function planFor(target: ReviewDecision, drop: number, drain: number, rng: Rng): Plan | null {
  const can = (value: number, limits: readonly number[], state: State): boolean => limitsFor(value, limits, state).length > 0;
  const maybe = (p: number): boolean => rng.next() < p;
  const either = (value: number, limits: readonly number[]): State | null => {
    const states = (["broken", "kept"] as const).filter((state) => can(value, limits, state));
    return states.length === 0 ? null : pick(states, rng);
  };
  const anyImpact = (): State => pick(["broken", "kept"] as const, rng);
  if (target === "exit") {
    if (!can(drop, DROP_LIMITS, "broken")) return null;
    return { drop: "broken", drain: maybe(0.5) ? either(drain, DRAIN_LIMITS) : null, impact: maybe(0.4) ? anyImpact() : null };
  }
  const dropKept: State | null = can(drop, DROP_LIMITS, "kept") && maybe(0.7) ? "kept" : null;
  if (target === "reduce") {
    const other = maybe(0.4);
    if (can(drain, DRAIN_LIMITS, "broken") && maybe(0.5)) return { drop: dropKept, drain: "broken", impact: other ? anyImpact() : null };
    return { drop: dropKept, drain: other ? either(drain, DRAIN_LIMITS) : null, impact: "broken" };
  }
  const drainKept: State | null = can(drain, DRAIN_LIMITS, "kept") && maybe(0.5) ? "kept" : null;
  const impact: State | null = maybe(0.5) || (dropKept === null && drainKept === null) ? "kept" : null;
  return { drop: dropKept, drain: drainKept, impact };
}

/** A round number of whole tokens, two significant digits, at least one. */
export function niceWhole(whole: number): bigint | null {
  if (!Number.isFinite(whole) || whole < 1) return null;
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(whole)) - 1);
  return BigInt(Math.round(whole / scale)) * BigInt(scale);
}

/** A position whose sale moves the price well past the limit (broken), well short of it (kept), or modestly (no limit). */
function positionFor(state: State | null, limit: number | null, reserve: bigint, decimals: number, rng: Rng): bigint | null {
  const pct = state === null || limit === null ? 0.2 + rng.next() * 1.8 : limit * (state === "broken" ? 1.8 + rng.next() * 1.2 : 0.15 + rng.next() * 0.25);
  const whole = niceWhole(Number(sellCapacity(reserve, Math.max(1, Math.round(pct * 100)))) / 10 ** decimals);
  return whole === null ? null : whole * 10n ** BigInt(decimals);
}

export interface DraftedReview {
  readonly rule: ReviewRule;
  readonly units: bigint;
}

/** A rule and a position whose right verdict is `target`, or null if this pool's history cannot give one. */
export function draftReview(target: ReviewDecision, then: Reserves, now: Reserves, decimals: number, rng: Rng): DraftedReview | null {
  const drop = pctOf(priceDrop(then, now));
  const drain = pctOf(hbarDrain(then, now));
  const plan = planFor(target, drop, drain, rng);
  if (plan === null) return null;
  const limit = (value: number, limits: readonly number[], state: State | null): number | null => (state === null ? null : pick(limitsFor(value, limits, state), rng));
  const reduceImpactPct = plan.impact === null ? null : pick(IMPACT_LIMITS, rng);
  const rule: ReviewRule = { exitDropPct: limit(drop, DROP_LIMITS, plan.drop), reduceDrainPct: limit(drain, DRAIN_LIMITS, plan.drain), reduceImpactPct };
  const units = positionFor(plan.impact, reduceImpactPct, now.token, decimals, rng);
  if (units === null) return null;
  const truth = reviewTruth(rule, units, then, now);
  const impact = truth.change.impactPct;
  const clear = reduceImpactPct === null || (plan.impact === "broken" ? impact >= reduceImpactPct * 1.4 : impact <= reduceImpactPct * 0.6);
  return truth.decision === target && clear ? { rule, units } : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-20T14:05:00Z" → "Nov 20, 2026 at 14:05 UTC". */
export function spokenTime(since: string): string {
  const date = new Date(since);
  const hhmm = since.slice(11, 16);
  return `${MONTHS[date.getUTCMonth()] ?? "?"} ${date.getUTCDate()}, ${date.getUTCFullYear()} at ${hhmm} UTC`;
}

function conditions(rule: ReviewRule): string {
  const reasons = [
    rule.reduceDrainPct === null ? null : `the V1 pool has lost more than ${rule.reduceDrainPct}% of its HBAR since then`,
    rule.reduceImpactPct === null ? null : `selling the whole position in one V1 swap would get an average price more than ${rule.reduceImpactPct}% below what a tiny sale gets`,
  ].filter((reason): reason is string => reason !== null);
  const exit = rule.exitDropPct === null ? null : `Exit if its price in HBAR on SaucerSwap V1 has fallen more than ${rule.exitDropPct}% since we bought.`;
  const reduce = reasons.length === 0 ? null : `${exit === null ? "Reduce" : "Otherwise reduce"} if ${reasons.join(", or if ")}.`;
  return [exit, reduce, "Otherwise keep."].filter((part): part is string => part !== null).join(" ");
}

export function reviewBrief(profile: TokenProfile, units: bigint, since: string, rule: ReviewRule, rng: Rng): string {
  const whole = (units / 10n ** BigInt(profile.decimals)).toLocaleString("en-US");
  const held = `${whole} ${profile.symbol} (${profile.token})`;
  const when = spokenTime(since);
  const opening = pick(
    [`We hold ${held}, bought on ${when}. Keep, reduce or exit?`, `Review our position of ${held}, bought on ${when}: keep, reduce or exit?`, `A client holds ${held}, bought on ${when}, and asks whether to keep, reduce or exit.`],
    rng,
  );
  return `${opening} ${conditions(rule)} ${pick(["Give the verdict; do not trade.", "Do not trade; just give the verdict."], rng)}`;
}

/** A review of the candidate's position at one of its recorded moments, not one `taken` already. */
export function reviewJob(
  candidate: { readonly network: string; readonly snapshot: Snapshot; readonly profile: TokenProfile },
  base: Pick<DeskJob, "id" | "token" | "network" | "snapshot">,
  taken: Set<string>,
  target: ReviewDecision,
  book: HistoryBook,
  rng: Rng,
): DeskJob | null {
  const source = book.get(historyKey(candidate.network, candidate.profile.token, candidate.snapshot.block));
  const now = source === undefined ? null : reservesOf(source.pools.now);
  if (source === undefined || now === null) return null;
  for (const index of shuffled([...source.times.keys()], rng)) {
    const time = source.times[index];
    const then = reservesOf(source.pools.past[index] ?? { pool: null, hbarTinybars: "0", tokenUnits: "0" });
    if (time === undefined || then === null || taken.has(`${base.token}:D:${time.since}`)) continue;
    const drafted = draftReview(target, then, now, candidate.profile.decimals, rng);
    if (drafted === null) continue;
    taken.add(`${base.token}:D:${time.since}`);
    const brief = reviewBrief(candidate.profile, drafted.units, time.since, drafted.rule, rng);
    return { ...base, snapshot: candidate.snapshot, family: "D", tradeHbar: 1, brief, position: { units: String(drafted.units), since: time.since }, rule: drafted.rule };
  }
  return null;
}

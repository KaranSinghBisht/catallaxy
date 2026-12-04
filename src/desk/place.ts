import type { PlaceRule, YieldPool } from "./types";
import { countedPct, type PoolYield } from "./yields";

/**
 * Family C's arithmetic: which pools a brief allows, the best plan it allows, and what a plan earns.
 * A plan splits the cash in whole percent between pools and "cash"; cash earns nothing.
 */

/** A listed pool with its figures on the job's date, and those of its tokens whose issuer can freeze holders. */
export interface Candidate {
  readonly listing: YieldPool;
  readonly figures: PoolYield;
  readonly frozen: readonly string[];
}

export interface PlanPart {
  readonly pool: string;
  readonly pct: number;
}

export interface Plan {
  /** Pools best first, then cash if any stays unplaced. */
  readonly parts: readonly PlanPart[];
  /** What the plan earns per year, in percent of the cash, counted as the brief counts it. */
  readonly yieldPct: number;
}

const usd = (value: number): string => `$${Math.round(value).toLocaleString("en-US")}`;

/** Why the brief rules a pool out, or null if it allows it. */
export function ruledOut(candidate: Candidate, rule: PlaceRule): string | null {
  const { listing, figures, frozen } = candidate;
  if (rule.minTvlUsd !== null && figures.tvlUsd < rule.minTvlUsd) return `holds ${usd(figures.tvlUsd)}, below the brief's ${usd(rule.minTvlUsd)}`;
  if (rule.noFreeze && frozen.length > 0) return `holds ${frozen.join(" and ")}, which can be frozen`;
  if (rule.singleOnly && listing.exposure !== "single") return "holds two tokens, so it carries impermanent loss";
  return null;
}

/** The best allowed pools first; ties go to the lower pool ID, so the answer never depends on order. */
function ranked(candidates: readonly Candidate[], rule: PlaceRule): Candidate[] {
  const earns = (candidate: Candidate): number => countedPct(candidate.figures, rule.feesOnly);
  return candidates
    .filter((candidate) => ruledOut(candidate, rule) === null && earns(candidate) > 0)
    .sort((a, b) => earns(b) - earns(a) || a.listing.pool.localeCompare(b.listing.pool));
}

/** What a plan earns per year, in percent of the cash. Cash and unknown pools earn nothing. */
export function planYield(parts: readonly PlanPart[], candidates: readonly Candidate[], feesOnly: boolean): number {
  const byPool = new Map(candidates.map((candidate) => [candidate.listing.pool, candidate]));
  return parts.reduce((sum, part) => {
    const candidate = byPool.get(part.pool);
    return candidate === undefined ? sum : sum + (part.pct * countedPct(candidate.figures, feesOnly)) / 100;
  }, 0);
}

/** The plan the brief allows that earns the most: the best pools in turn, each up to the cap, the rest as cash. */
export function bestPlan(candidates: readonly Candidate[], rule: PlaceRule): Plan {
  const cap = rule.maxPoolPct ?? 100;
  let left = 100 - (rule.minCashPct ?? 0);
  const parts: PlanPart[] = [];
  for (const candidate of ranked(candidates, rule)) {
    if (left <= 0) break;
    const pct = Math.min(cap, left);
    parts.push({ pool: candidate.listing.pool, pct });
    left -= pct;
  }
  const placed = parts.reduce((sum, part) => sum + part.pct, 0);
  if (placed < 100) parts.push({ pool: "cash", pct: 100 - placed });
  return { parts, yieldPct: planYield(parts, candidates, rule.feesOnly) };
}

/** What breaks the brief in a plan, or null if nothing does. */
export function planProblem(parts: readonly PlanPart[], candidates: readonly Candidate[], rule: PlaceRule): string | null {
  const total = parts.reduce((sum, part) => sum + part.pct, 0);
  if (total !== 100) return `the allocation adds up to ${total}%, not 100%`;
  const byPool = new Map(candidates.map((candidate) => [candidate.listing.pool, candidate]));
  const seen = new Set<string>();
  for (const part of parts) {
    if (seen.has(part.pool)) return `${part.pool} appears twice`;
    seen.add(part.pool);
    if (part.pool === "cash") continue;
    const candidate = byPool.get(part.pool);
    if (candidate === undefined) return `${part.pool} is not a pool listed for this job with figures on its date`;
    const why = ruledOut(candidate, rule);
    if (why !== null) return `${candidate.listing.symbol} (${candidate.listing.project}) ${why}`;
    if (rule.maxPoolPct !== null && part.pct > rule.maxPoolPct) return `${part.pct}% in ${candidate.listing.symbol} is above the brief's ${rule.maxPoolPct}% for one pool`;
  }
  const cash = parts.find((part) => part.pool === "cash")?.pct ?? 0;
  if (rule.minCashPct !== null && cash < rule.minCashPct) return `${cash}% as cash is below the brief's ${rule.minCashPct}%`;
  return null;
}

/**
 * The tokens a desk must check for freeze keys, in order, to be sure of the best plan: those of the pools
 * the plan would use, planning again after each check, as a token found frozen rules its pools out.
 */
export function freezeChecks(candidates: readonly Candidate[], rule: PlaceRule): string[] {
  if (!rule.noFreeze) return [];
  const checked: string[] = [];
  for (;;) {
    const known = candidates.map((candidate) => ({ ...candidate, frozen: candidate.frozen.filter((token) => checked.includes(token)) }));
    const used = bestPlan(known, rule).parts.flatMap((part) => known.find((candidate) => candidate.listing.pool === part.pool)?.listing.tokens ?? []);
    const next = used.find((token) => !checked.includes(token));
    if (next === undefined) return checked;
    checked.push(next);
  }
}

/** A plan in one line, for notes: "50% SAUCE-HBAR (saucerswap-v1, d88fe316…), 50% cash". */
export function describePlan(parts: readonly PlanPart[], candidates: readonly Candidate[]): string {
  const byPool = new Map(candidates.map((candidate) => [candidate.listing.pool, candidate.listing]));
  return parts
    .map((part) => {
      const listing = byPool.get(part.pool);
      return listing === undefined ? `${part.pct}% ${part.pool}` : `${part.pct}% ${listing.symbol} (${listing.project}, ${part.pool.slice(0, 8)}…)`;
    })
    .join(", ");
}

/** A percentage for notes, to two decimals. */
export const pctText = (value: number): string => (Math.round(value * 100) / 100).toFixed(2);

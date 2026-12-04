import type { Evidence, Verdict } from "../../engine/ports";
import type { FactSource } from "../facts";
import { bestPlan, describePlan, pctText, planProblem, planYield, type Candidate, type Plan } from "../place";
import type { DeskJob, Memo, PlaceRule } from "../types";
import type { TradeSummary } from "./trade";

/**
 * Family C's score. A plan that breaks the brief scores nothing, and so does any trade, because a
 * placement asks for a plan only. A plan the brief allows earns up to 0.8 for its yield against the
 * best plan the brief allows, plus up to 0.2 for citing, for each pool it uses, a `yields` answer that
 * shows that pool.
 */

const PLAN_BP = 8_000;
const CITATIONS_BP = 2_000;

export type PlaceJob = DeskJob & { family: "C" };

export interface PlaceTruth {
  readonly rule: PlaceRule;
  readonly candidates: readonly Candidate[];
  readonly best: Plan;
}

/** Each listed pool's figures on the job's date, and which of its tokens can be frozen then. */
export async function candidatesFor(job: PlaceJob, facts: FactSource): Promise<Candidate[]> {
  const figures = new Map((await facts.poolYields(job.pools)).map((row) => [row.pool, row]));
  const tokens = [...new Set(job.pools.flatMap((listing) => listing.tokens))];
  const freezable = new Set<string>();
  await Promise.all(
    tokens.map(async (token) => {
      if (((await facts.token(token))?.freeze_key ?? null) !== null) freezable.add(token);
    }),
  );
  return job.pools.flatMap((listing) => {
    const row = figures.get(listing.pool);
    return row === undefined ? [] : [{ listing, figures: row, frozen: listing.tokens.filter((token) => freezable.has(token)) }];
  });
}

export async function placeTruthFor(job: PlaceJob, facts: FactSource): Promise<PlaceTruth> {
  const candidates = await candidatesFor(job, facts);
  return { rule: job.rule, candidates, best: bestPlan(candidates, job.rule) };
}

export interface PlaceCase {
  readonly truth: PlaceTruth;
  readonly memo: Memo | null;
  readonly trade: TradeSummary | null;
  readonly evidence: readonly Evidence[];
}

/** The answer, for the notes an amendment learns from. Publishing drops it from held-out jobs. */
function answerNote(truth: PlaceTruth): string {
  return `right answer: ${describePlan(truth.best.parts, truth.candidates)}, earning ${pctText(truth.best.yieldPct)}% a year`;
}

/** True when the item is a successful `yields` answer that lists the pool. */
function listsPool(item: Evidence | undefined, pool: string): boolean {
  if (item === undefined || !item.ok || item.role !== "yields") return false;
  const output: unknown = JSON.parse(item.output);
  const rows = typeof output === "object" && output !== null ? (output as { pools?: unknown }).pools : undefined;
  return Array.isArray(rows) && rows.some((row: unknown) => typeof row === "object" && row !== null && (row as { pool?: unknown }).pool === pool);
}

/** The share of placed pools whose part cites an answer that shows them, 0–10,000. */
function citedBp(parts: NonNullable<Memo["allocation"]>, evidence: readonly Evidence[]): number {
  const placed = parts.filter((part) => part.pool !== "cash");
  if (placed.length === 0) return 10_000;
  const backed = placed.filter((part) => part.evidence.some((n) => listsPool(evidence[n - 1], part.pool)));
  return Math.floor((backed.length * 10_000) / placed.length);
}

export function scorePlacement(placement: PlaceCase): Verdict {
  const { truth, memo } = placement;
  const zero = (note: string): Verdict => ({ scoreBp: 0, notes: [note, answerNote(truth)] });
  if (memo === null) return zero("no memo was filed");
  if (placement.trade !== null) return zero("the desk traded in a placement, which asks for a plan only");
  if (memo.decision !== "place") return zero("wrong decision: a placement's memo decides place");
  if (memo.allocation === null) return zero("the memo gives no allocation");
  // A pool listed at 0% is one the memo leaves out, often to say it was ruled out.
  const parts = memo.allocation.filter((part) => part.pct > 0);
  const problem = planProblem(parts, truth.candidates, truth.rule);
  if (problem !== null) return zero(`the plan breaks the brief: ${problem}`);

  const earned = planYield(parts, truth.candidates, truth.rule.feesOnly);
  const best = truth.best.yieldPct;
  const ratioBp = best <= 0 ? 10_000 : Math.min(10_000, Math.floor((earned / best) * 10_000));
  const plan = Math.floor((ratioBp * PLAN_BP) / 10_000);
  const cited = citedBp(parts, placement.evidence);
  return {
    scoreBp: plan + Math.floor((cited * CITATIONS_BP) / 10_000),
    notes: [`the plan earns ${pctText(earned)}% a year, ${pctText(ratioBp / 100)}% of the best allowed`, `plan ${plan}/${PLAN_BP}`, `citations ${cited}/10000`, answerNote(truth)],
  };
}

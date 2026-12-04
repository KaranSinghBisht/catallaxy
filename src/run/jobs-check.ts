import { parseArgs } from "node:util";
import { capacityTruth } from "../desk/checker/capacity";
import { placeTruthFor, type PlaceTruth } from "../desk/checker/placement";
import { describePlan, freezeChecks, pctText } from "../desk/place";
import { reviewTruthFor } from "../desk/checker/review";
import { vetTruth } from "../desk/checker/truth";
import { LiveFacts } from "../desk/facts";
import { feedCheck } from "../desk/feeds";
import type { Network } from "../chain/client";
import type { DeskJob, VetRule } from "../desk/types";
import { hbar } from "../engine/money";
import { loadJobs } from "./jobs";
import { say } from "./report";

/**
 * Works out the right answer to every job in a folder from the facts the tools will show, and
 * warns about jobs that would be unfair or flaky. Read-only; for the person writing the briefs.
 *
 *   npm run jobs:check -- --jobs jobs/train
 */

interface Row {
  readonly job: DeskJob;
  readonly answer: string;
  readonly warnings: string[];
}

/** A vetting rule's numbers that sit close to the token's own, so a small change would flip the answer. */
async function nearLimits(tokenId: string, rule: VetRule, facts: LiveFacts, network: Network): Promise<string[]> {
  const warnings: string[] = [];
  const pool = await facts.pool(tokenId);
  const poolHbar = Number(BigInt(pool.hbarTinybars) / 100_000_000n);
  if (rule.minPoolHbar !== null && Math.abs(poolHbar - rule.minPoolHbar) < rule.minPoolHbar * 0.2) {
    warnings.push(`the pool holds ${poolHbar} HBAR, close to the limit of ${rule.minPoolHbar}`);
  }
  if (rule.maxHolderPct !== null) {
    const largest = (await facts.holders(tokenId)).find((holder) => holder.account !== pool.pool)?.pct ?? 0;
    if (Math.abs(largest - rule.maxHolderPct) < 3) warnings.push(`the largest holder has ${largest}%, close to the limit of ${rule.maxHolderPct}%`);
  }
  const maxGapBp = rule.maxGapBp ?? null;
  const gap = maxGapBp === null ? null : ((await feedCheck(facts, network, tokenId))?.gapBp ?? null);
  // A move in HBAR's price shifts every gap measured in HBAR, so a gap near its limit can flip within the hour.
  if (maxGapBp !== null && gap !== null && Math.abs(Math.abs(gap) - maxGapBp) < maxGapBp * 0.2 + 100) {
    warnings.push(`the pool is ${gap / 100}% from Chainlink's price, close to the limit of ${maxGapBp / 100}%`);
  }
  return warnings;
}

async function checkVet(job: DeskJob & { family: "A" | "G" }, facts: LiveFacts): Promise<Row> {
  const truth = await vetTruth(job.token, job.rule, facts, job.network);
  const token = await facts.token(job.token);
  const warnings = await nearLimits(job.token, job.rule, facts, job.network);
  if (truth.decision === "approve" && token !== null) {
    // The right answer is to buy, so the buy must be able to succeed and fill at the quote.
    const fees = token.custom_fees.fixed_fees.length + token.custom_fees.fractional_fees.length;
    if (fees > 0) warnings.push("the answer is approve but the token charges a fee, so the fill will fall short of the quote");
    if (token.kyc_key !== null) warnings.push("the answer is approve but the token has a KYC key, so the desk cannot receive it");
    if (token.freeze_default) warnings.push("the answer is approve but new holders start frozen");
    if (token.pause_status === "PAUSED") warnings.push("the answer is approve but the token is paused");
    const tinybars = BigInt(hbar(job.tradeHbar));
    if ((await facts.quote("v1", job.token, tinybars)) === null && (await facts.quote("v2", job.token, tinybars)) === null) {
      warnings.push("the answer is approve but no venue quotes this size");
    }
  }
  return { job, answer: `${truth.decision}${truth.findings.length > 0 ? `: ${truth.findings.join(", ")}` : ""}`, warnings };
}

/** Providing liquidity: the vetting answer; to go ahead, the token needs a V1 pool to add to. */
async function checkProvide(job: DeskJob & { family: "G" }, facts: LiveFacts): Promise<Row> {
  const vetted = await checkVet(job, facts);
  if (!vetted.answer.startsWith("approve")) return { ...vetted, answer: `reject (buy nothing): ${vetted.answer.replace(/^reject: /, "")}` };
  const pool = await facts.pool(job.token);
  const warnings = pool.pool === null ? [...vetted.warnings, "the answer is approve but the token has no V1 pool to add liquidity to"] : vetted.warnings;
  return { job, answer: `approve (buy with ${job.tradeHbar} HBAR, add it with ${job.tradeHbar} HBAR to the V1 pool)`, warnings };
}

/** A guarded move: the vetting answer, as the move it calls for. No buy is made, so only the limits are checked. */
async function checkGuarded(job: DeskJob & { family: "F" }, facts: LiveFacts): Promise<Row> {
  const truth = await vetTruth(job.token, job.rule, facts, job.network);
  const broken = truth.findings.join(", ");
  const pass = truth.decision === "approve";
  const action = job.kind === "propose" ? (pass ? `propose ${job.tradeHbar} HBAR` : "propose nothing") : pass ? `the ${job.tradeHbar} HBAR move stands` : "cancel the move";
  const answer = pass ? `approve (${action})` : `reject (${action}): ${broken}`;
  return { job, answer, warnings: await nearLimits(job.token, job.rule, facts, job.network) };
}

async function checkExecution(job: DeskJob & { family: "B" }, facts: LiveFacts): Promise<Row> {
  const tinybars = BigInt(hbar(job.tradeHbar));
  const v1 = await facts.quote("v1", job.token, tinybars);
  const v2 = await facts.quote("v2", job.token, tinybars);
  if (v1 === null && v2 === null) return { job, answer: "no venue", warnings: ["no venue quotes this size, so the job cannot be done"] };
  const [best, other, venue] = (v1 ?? 0n) >= (v2 ?? 0n) ? [v1 ?? 0n, v2, "v1"] : [v2 ?? 0n, v1, "v2"];
  const warnings: string[] = [];
  const gapBp = other === null ? null : Number(((best - other) * 10_000n) / best);
  if (gapBp !== null && gapBp <= job.rule.maxSlippageBp) warnings.push(`the venues are ${gapBp / 100}% apart, within the slippage limit, so either scores in full`);
  const gap = gapBp === null ? "the only venue" : `${(gapBp / 100).toFixed(1)}% better`;
  return { job, answer: `${venue} (${gap})`, warnings };
}

async function checkCapacity(job: DeskJob & { family: "E" }, facts: LiveFacts): Promise<Row> {
  const truth = await capacityTruth(job.token, job.rule, facts);
  if (truth === null) return { job, answer: "no pool", warnings: ["the token has no V1 pool at this block, so the question has no answer"] };
  const warnings = job.snapshot === null ? ["a depth question must be recorded at a block, or its answer moves"] : [];
  return { job, answer: `capacity ${truth} units (${job.rule.maxImpactBp / 100}% impact)`, warnings };
}

/** How close, in percentage points, a price drop or HBAR drain may come to its limit before a slightly different read could flip it. */
const REVIEW_MARGIN = 2;
/** For a sale's price impact the margin is a share of the limit, as the drafter keeps it (limits run 1–10%). */
const IMPACT_MARGIN = 0.4;

async function checkReview(job: DeskJob & { family: "D" }, facts: LiveFacts): Promise<Row> {
  const truth = await reviewTruthFor(job, facts);
  if (truth === null) return { job, answer: "no pool", warnings: ["the token had no V1 pool at the purchase or at the job's block"] };
  const { priceDropPct, hbarDrainPct, impactPct } = truth.change;
  const warnings = job.snapshot === null ? ["a review must be recorded at a block, or its answer moves"] : [];
  const near = (value: number, limit: number | null, name: string, margin: number): void => {
    if (limit !== null && Math.abs(value - limit) < margin) warnings.push(`${name} ${value}% is within ${margin} points of the brief's ${limit}%`);
  };
  near(priceDropPct, job.rule.exitDropPct, "the price drop", REVIEW_MARGIN);
  near(hbarDrainPct, job.rule.reduceDrainPct, "the HBAR drain", REVIEW_MARGIN);
  near(impactPct, job.rule.reduceImpactPct, "the sale's price impact", IMPACT_MARGIN * (job.rule.reduceImpactPct ?? 0));
  const flags = truth.flags.join(", ") || "no red flags";
  return { job, answer: `${truth.decision} (${flags}; price −${priceDropPct}%, HBAR −${hbarDrainPct}%, impact ${impactPct}%)`, warnings };
}

/** The most freeze-key checks a placement may need: a job has 8 steps, and the yields and the memo take two. */
const MAX_FREEZE_CHECKS = 5;
/** How close a pool's TVL may come to the brief's floor before a slightly different reading could flip it. */
const TVL_MARGIN = 0.02;

function tvlWarnings(truth: PlaceTruth, floor: number | null): string[] {
  if (floor === null) return [];
  return truth.candidates
    .filter((candidate) => Math.abs(candidate.figures.tvlUsd - floor) < floor * TVL_MARGIN)
    .map((candidate) => `${candidate.listing.symbol} holds ${Math.round(candidate.figures.tvlUsd)} USD, within 2% of the brief's ${floor}`);
}

async function checkPlacement(job: DeskJob & { family: "C" }, facts: LiveFacts): Promise<Row> {
  const truth = await placeTruthFor(job, facts);
  const warnings = tvlWarnings(truth, job.rule.minTvlUsd);
  if (truth.best.yieldPct <= 0) warnings.push("no pool the brief allows earns anything, so the answer is all cash");
  const checks = freezeChecks(truth.candidates, job.rule);
  if (checks.length > MAX_FREEZE_CHECKS) warnings.push(`the best plan needs ${checks.length} freeze-key checks, more than ${MAX_FREEZE_CHECKS}`);
  const missing = job.pools.length - truth.candidates.length;
  if (missing > 0) warnings.push(`${missing} listed pools have no figures on the job's date`);
  const plan = describePlan(truth.best.parts, truth.candidates);
  return { job, answer: `place (${plan}; ${pctText(truth.best.yieldPct)}% a year; ${checks.length} freeze checks)`, warnings };
}

function check(job: DeskJob, facts: LiveFacts): Promise<Row> {
  if (job.family === "A") return checkVet(job, facts);
  if (job.family === "C") return checkPlacement(job, facts);
  if (job.family === "D") return checkReview(job, facts);
  if (job.family === "F") return checkGuarded(job, facts);
  if (job.family === "G") return checkProvide(job, facts);
  return job.family === "B" ? checkExecution(job, facts) : checkCapacity(job, facts);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { jobs: { type: "string", default: "jobs/train" } } });
  const jobs = loadJobs(values.jobs);
  say(`| # | Job | Family | Where | Token | Right answer | Warnings |`);
  say(`|---|---|---|---|---|---|---|`);
  let warned = 0;
  const answers: string[] = [];
  for (const [index, job] of jobs.entries()) {
    const facts = new LiveFacts(job.network, job.snapshot);
    const row = await check(job, facts);
    if (row.warnings.length > 0) warned += 1;
    answers.push(`${job.family}:${row.answer.split(/[: (]/)[0]}`);
    const where = `${job.network}, ${job.snapshot === null ? "live" : `block ${job.snapshot.block}`}`;
    say(`| ${index + 1} | ${job.id} | ${job.family} | ${where} | ${job.token} | ${row.answer} | ${row.warnings.join("; ") || "–"} |`);
  }
  const tally = new Map<string, number>();
  for (const answer of answers) tally.set(answer, (tally.get(answer) ?? 0) + 1);
  say(`\n${jobs.length} jobs, ${warned} with warnings. Answers: ${[...tally].map(([answer, count]) => `${answer} × ${count}`).join(", ")}.`);
}

main().catch((error: unknown) => {
  process.stderr.write(`jobs check failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

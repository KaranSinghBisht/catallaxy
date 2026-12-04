import { z } from "zod";
import { bestPlan, describePlan, type Candidate } from "../desk/place";
import { deskJobSchema, memoSchema, swapReceiptSchema, type DeskJob, type FindingCode, type Memo, type VetRule } from "../desk/types";
import type { BirthContext, Evidence, JobView, ModelPort } from "../engine/ports";
import type { Mind } from "../engine/types";

/**
 * A scripted expert, for testing the pipeline without a model. It CHEATS: it reads the job's
 * hidden rule, which no real mind ever sees. It then does what a perfect desk would do, using
 * only the tools' answers to judge the token.
 *
 * It exists to prove two things before any paid call: that the engine, tools, checker and chain
 * work together, and that every job can be solved from what the tools return. It is never part of
 * a result we report as learning.
 */

const powersOut = z.object({
  token: z.string(),
  freeze_key: z.unknown().nullable(),
  wipe_key: z.unknown().nullable(),
  pause_key: z.unknown().nullable(),
  kyc_key: z.unknown().nullable(),
  custom_fees: z.object({
    fixed_fees: z.array(z.unknown()),
    fractional_fees: z.array(z.object({ amount: z.object({ numerator: z.number(), denominator: z.number() }) })),
  }),
});
const depthOut = z.object({
  token: z.string(),
  venue: z.enum(["v1", "v2"]),
  hbar_in_tinybars: z.string(),
  tokens_out: z.string().nullable(),
  pool: z.object({ account: z.string().nullable(), hbar_tinybars: z.string(), token_units: z.string() }).optional(),
});
const holdersOut = z.object({ token: z.string(), top: z.array(z.object({ account: z.string(), pct: z.number() })) });
const yieldsOut = z.object({
  pools: z.array(
    z.object({
      pool: z.string(),
      project: z.string(),
      symbol: z.string(),
      tokens: z.array(z.string()),
      exposure: z.enum(["single", "multi"]),
      tvl_usd: z.number(),
      apy_pct: z.number(),
      fees_pct: z.number(),
      rewards_pct: z.number(),
      recorded: z.string(),
    }),
  ),
});

interface Found<T> {
  readonly n: number;
  readonly data: T;
}

/** The first successful answer from `role` that parses and passes `match`. */
function find<T>(evidence: readonly Evidence[], role: string, schema: z.ZodType<T>, match: (data: T) => boolean = () => true): Found<T> | null {
  for (const item of evidence) {
    if (item.role !== role || !item.ok) continue;
    const parsed = schema.safeParse(JSON.parse(item.output));
    if (parsed.success && match(parsed.data)) return { n: item.n, data: parsed.data };
  }
  return null;
}

interface Step {
  readonly role: string;
  readonly input: unknown;
}

const tinybarsOf = (hbar: number): string => String(Math.round(hbar * 100_000_000));

/** Quotes for the job's size on both venues, or the next quote to ask for. */
function quotes(job: DeskJob, evidence: readonly Evidence[]) {
  const size = tinybarsOf(job.tradeHbar);
  const at = (venue: "v1" | "v2") => find(evidence, "depth", depthOut, (d) => d.token === job.token && d.venue === venue && d.hbar_in_tinybars === size);
  const v1 = at("v1");
  const v2 = at("v2");
  const missing = v1 === null ? "v1" : v2 === null ? "v2" : null;
  const ask: Step | null = missing === null ? null : { role: "depth", input: { token: job.token, hbar: job.tradeHbar, venue: missing } };
  return { v1, v2, ask };
}

function buy(job: DeskJob, evidence: readonly Evidence[], slippageBp: number): Step | null {
  const { v1, v2 } = quotes(job, evidence);
  const out1 = BigInt(v1?.data.tokens_out ?? "0");
  const out2 = BigInt(v2?.data.tokens_out ?? "0");
  const [venue, out] = out1 >= out2 ? (["v1", out1] as const) : (["v2", out2] as const);
  if (out === 0n) return null;
  const minOut = (out * BigInt(10_000 - slippageBp)) / 10_000n;
  return { role: "swap", input: { token: job.token, hbar: job.tradeHbar, venue, min_tokens_out: String(minOut) } };
}

function report(decision: Memo["decision"], findings: Memo["findings"], evidence: readonly Evidence[], text: string): Step {
  const receipt = find(evidence, "swap", swapReceiptSchema);
  const memo: Memo = {
    decision,
    findings,
    venue: receipt?.data.venue ?? null,
    tokens_out: receipt?.data.tokens_out ?? null,
    answer_units: null,
    allocation: null,
    text,
  };
  return { role: "reporter", input: memoSchema.parse(memo) };
}

type Finding = Memo["findings"][number];

const feedOut = z.object({ token: z.string(), gap_pct: z.number().nullable(), feeds: z.array(z.object({ age_hours: z.number() })) });
type FeedFound = Found<z.infer<typeof feedOut>>;

/** The feed's answer when the rule has an oracle condition, or the step that asks for it. */
function oracle(job: DeskJob & { rule: VetRule }, evidence: readonly Evidence[]): { feed: FeedFound | null; ask: Step | null } {
  if ((job.rule.maxGapBp ?? null) === null && (job.rule.maxFeedAgeHours ?? null) === null) return { feed: null, ask: null };
  const feed = find(evidence, "feed", feedOut, (f) => f.token === job.token);
  return { feed, ask: feed === null ? { role: "feed", input: { token: job.token } } : null };
}

/** The oracle conditions the feed's answer breaks. */
function feedFindings(rule: VetRule, feed: FeedFound | null): FindingCode[] {
  if (feed === null) return [];
  const codes: FindingCode[] = [];
  const gap = feed.data.gap_pct;
  const maxGapBp = rule.maxGapBp ?? null;
  if (maxGapBp !== null && (gap === null || Math.round(Math.abs(gap) * 100) > maxGapBp)) codes.push("feed_gap");
  const maxAge = rule.maxFeedAgeHours ?? null;
  if (maxAge !== null && Math.max(...feed.data.feeds.map((one) => one.age_hours)) > maxAge) codes.push("feed_stale");
  return codes;
}

interface VetFacts {
  readonly powers: Found<z.infer<typeof powersOut>>;
  readonly v1: Found<z.infer<typeof depthOut>>;
  readonly holders: Found<z.infer<typeof holdersOut>> | null;
  readonly feed: FeedFound | null;
}

/** The broken conditions, judged from the tools' answers alone. */
function judge(rule: VetRule, facts: VetFacts): Finding[] {
  const found: Finding[] = [];
  const add = (code: FindingCode, n: number): void => void found.push({ code, evidence: [n] });
  const { powers, v1, holders, feed } = facts;
  for (const code of feedFindings(rule, feed)) add(code, feed?.n ?? 0);
  for (const power of rule.forbidKeys) {
    if (powers.data[`${power}_key`] !== null) add(`${power}_key`, powers.n);
  }
  const fees = powers.data.custom_fees;
  const feeTooHigh = fees.fixed_fees.length > 0 || fees.fractional_fees.some((fee) => fee.amount.numerator * 10_000 > (rule.maxFeeBp ?? 0) * fee.amount.denominator);
  if (rule.maxFeeBp !== null && feeTooHigh) add("custom_fee", powers.n);
  const poolTinybars = BigInt(v1.data.pool?.hbar_tinybars ?? "0");
  if (rule.minPoolHbar !== null && poolTinybars < BigInt(tinybarsOf(rule.minPoolHbar))) add("low_liquidity", v1.n);
  if (rule.maxHolderPct !== null && holders !== null) {
    const largest = holders.data.top.find((holder) => holder.account !== v1.data.pool?.account);
    if (largest !== undefined && largest.pct > rule.maxHolderPct) add("holder_concentration", holders.n);
  }
  return found;
}

function vetPlan(job: DeskJob & { family: "A" }, evidence: readonly Evidence[]): Step | null {
  const powers = find(evidence, "powers", powersOut, (p) => p.token === job.token);
  if (powers === null) return { role: "powers", input: { token: job.token } };
  const { v1, ask } = quotes(job, evidence);
  if (ask !== null || v1 === null) return ask;
  const holders = find(evidence, "holders", holdersOut, (h) => h.token === job.token);
  if (job.rule.maxHolderPct !== null && holders === null) return { role: "holders", input: { token: job.token } };
  const { feed, ask: askFeed } = oracle(job, evidence);
  if (askFeed !== null) return askFeed;

  const findings = judge(job.rule, { powers, v1, holders, feed });
  if (findings.length > 0) return report("reject", findings, evidence, "The token breaks the brief's conditions, so the desk did not buy.");
  if (find(evidence, "swap", swapReceiptSchema) === null) return buy(job, evidence, 100);
  return report("approve", [], evidence, "Every condition holds. The desk bought the token.");
}

const liquidityOut = z.object({ op: z.literal("add") });

/** Providing liquidity: vet the token as for family A, buy it, then add it with as much HBAR to its V1 pool. */
function providePlan(job: DeskJob & { family: "G" }, evidence: readonly Evidence[]): Step | null {
  const powers = find(evidence, "powers", powersOut, (p) => p.token === job.token);
  if (powers === null) return { role: "powers", input: { token: job.token } };
  const { v1, ask } = quotes(job, evidence);
  if (ask !== null || v1 === null) return ask;
  const holders = find(evidence, "holders", holdersOut, (h) => h.token === job.token);
  if (job.rule.maxHolderPct !== null && holders === null) return { role: "holders", input: { token: job.token } };
  const { feed, ask: askFeed } = oracle(job, evidence);
  if (askFeed !== null) return askFeed;

  const findings = judge(job.rule, { powers, v1, holders, feed });
  if (findings.length > 0) return report("reject", findings, evidence, "The token breaks the brief's conditions, so the desk bought nothing and added no liquidity.");
  if (find(evidence, "swap", swapReceiptSchema) === null) return buy(job, evidence, 100);
  if (find(evidence, "liquidity", liquidityOut) === null) return { role: "liquidity", input: { op: "add", hbar: job.tradeHbar } };
  return report("approve", [], evidence, "Every condition holds. The desk bought the token and added it with HBAR to its V1 pool.");
}

const scheduleOut = z.object({ op: z.enum(["propose", "show", "cancel"]) });

/** A guarded move: vet the token as for family A, then propose the move, or let the waiting one stand or cancel it. */
function guardedPlan(job: DeskJob & { family: "F" }, evidence: readonly Evidence[]): Step | null {
  const powers = find(evidence, "powers", powersOut, (p) => p.token === job.token);
  if (powers === null) return { role: "powers", input: { token: job.token } };
  const v1 = find(evidence, "depth", depthOut, (d) => d.token === job.token && d.venue === "v1");
  if (v1 === null) return { role: "depth", input: { token: job.token, hbar: 1, venue: "v1" } };
  const holders = find(evidence, "holders", holdersOut, (h) => h.token === job.token);
  if (job.rule.maxHolderPct !== null && holders === null) return { role: "holders", input: { token: job.token } };
  const { feed, ask: askFeed } = oracle(job, evidence);
  if (askFeed !== null) return askFeed;

  const findings = judge(job.rule, { powers, v1, holders, feed });
  const moved = find(evidence, "schedule", scheduleOut, (s) => s.op !== "show");
  if (job.kind === "propose") {
    if (findings.length > 0) return report("reject", findings, evidence, "The token breaks the brief's conditions, so the desk proposed no move.");
    if (moved === null) return { role: "schedule", input: { op: "propose", hbar: job.tradeHbar } };
    return report("approve", [], evidence, "Every condition holds. The move waits for the client's signature.");
  }
  if (findings.length === 0) return report("approve", [], evidence, "Every condition holds, so the move stands for the client to sign.");
  if (moved === null) return { role: "schedule", input: { op: "cancel", hbar: null } };
  return report("reject", findings, evidence, "The token breaks the brief's conditions, so the desk cancelled the move.");
}

function executionPlan(job: DeskJob & { family: "B" }, evidence: readonly Evidence[]): Step | null {
  const { ask } = quotes(job, evidence);
  if (ask !== null) return ask;
  if (find(evidence, "swap", swapReceiptSchema) === null) return buy(job, evidence, job.rule.maxSlippageBp);
  return report("approve", [], evidence, "Bought at the better venue.");
}

const calcOut = z.object({ expression: z.string(), value: z.string() });
const historyOut = z.object({
  token: z.string(),
  now: z.object({ pool: z.object({ token_units: z.string() }).nullable() }),
  price_drop_pct: z.number().nullable(),
  hbar_drain_pct: z.number().nullable(),
});

/** Reads the pool's history, works out the sale's price impact with calc when the brief asks, and gives the verdict. */
function reviewPlan(job: DeskJob & { family: "D" }, evidence: readonly Evidence[]): Step | null {
  const past = find(evidence, "history", historyOut, (h) => h.token === job.token);
  if (past === null) return { role: "history", input: { token: job.token, since: job.position.since } };
  const { rule } = job;
  const flags: Finding[] = [];
  const cite = (code: Finding["code"]): void => void flags.push({ code, evidence: [past.n] });
  if (rule.exitDropPct !== null && (past.data.price_drop_pct ?? 0) > rule.exitDropPct) cite("price_drop");
  if (rule.reduceDrainPct !== null && (past.data.hbar_drain_pct ?? 0) > rule.reduceDrainPct) cite("liquidity_drain");
  if (rule.reduceImpactPct !== null) {
    const units = job.position.units;
    const expression = `100 * 997 * ${units} / (1000 * ${past.data.now.pool?.token_units ?? "0"} + 997 * ${units})`;
    const impact = find(evidence, "calc", calcOut, (c) => c.expression === expression);
    if (impact === null) return { role: "calc", input: { expression } };
    if (Number(impact.data.value) > rule.reduceImpactPct) cite("price_impact");
  }
  const decision = flags.some((flag) => flag.code === "price_drop") ? "exit" : flags.length > 0 ? "reduce" : "keep";
  return report(decision, flags, evidence, `Review of the position: ${decision}.`);
}

/** Reads the V1 pool's token reserve, works out the capacity with calc, and reports it. */
function capacityPlan(job: DeskJob & { family: "E" }, evidence: readonly Evidence[]): Step | null {
  const v1 = find(evidence, "depth", depthOut, (d) => d.token === job.token && d.venue === "v1" && d.pool !== undefined);
  if (v1 === null) return { role: "depth", input: { token: job.token, hbar: 1, venue: "v1" } };
  const reserve = v1.data.pool?.token_units ?? "0";
  const p = job.rule.maxImpactBp;
  const expression = `floor(1000 * ${p} * ${reserve} / (997 * (10000 - ${p})))`;
  const result = find(evidence, "calc", calcOut, (c) => c.expression === expression);
  if (result === null) return { role: "calc", input: { expression } };
  const memo: Memo = {
    decision: "report",
    findings: [],
    venue: null,
    tokens_out: null,
    answer_units: result.data.value,
    allocation: null,
    text: `One sale of up to ${result.data.value} units stays within the price impact limit on SaucerSwap V1.`,
  };
  return { role: "reporter", input: memoSchema.parse(memo) };
}

/** Which tokens the `powers` answers so far show can be frozen (true) or not (false). */
function freezeChecks(evidence: readonly Evidence[]): Map<string, boolean> {
  const checked = new Map<string, boolean>();
  for (const item of evidence) {
    if (item.role !== "powers" || !item.ok) continue;
    const parsed = powersOut.safeParse(JSON.parse(item.output));
    if (parsed.success) checked.set(parsed.data.token, parsed.data.freeze_key !== null);
  }
  return checked;
}

/** Family C: list the yields, check the tokens of the pools the plan would use for freeze keys, then file the best plan. */
function placePlan(job: DeskJob & { family: "C" }, evidence: readonly Evidence[]): Step | null {
  const listed = find(evidence, "yields", yieldsOut);
  if (listed === null) return { role: "yields", input: { sort_by: job.rule.feesOnly ? "fees" : "apy" } };
  const checked = freezeChecks(evidence);
  const candidates: Candidate[] = listed.data.pools.map((row) => ({
    listing: { pool: row.pool, project: row.project, symbol: row.symbol, tokens: row.tokens, exposure: row.exposure },
    figures: { pool: row.pool, date: row.recorded, tvlUsd: row.tvl_usd, apyPct: row.apy_pct, feesPct: row.fees_pct, rewardsPct: row.rewards_pct },
    frozen: row.tokens.filter((token) => checked.get(token) === true),
  }));
  const plan = bestPlan(candidates, job.rule);
  if (job.rule.noFreeze) {
    const used = plan.parts.flatMap((part) => candidates.find((candidate) => candidate.listing.pool === part.pool)?.listing.tokens ?? []);
    const unchecked = used.find((token) => !checked.has(token));
    if (unchecked !== undefined) return { role: "powers", input: { token: unchecked } };
  }
  const allocation = plan.parts.map((part) => ({ pool: part.pool, pct: part.pct, evidence: part.pool === "cash" ? [] : [listed.n] }));
  const memo: Memo = { decision: "place", findings: [], venue: null, tokens_out: null, answer_units: null, allocation, text: `Plan: ${describePlan(plan.parts, candidates)}.` };
  return { role: "reporter", input: memoSchema.parse(memo) };
}

/** What a perfect desk does next, or null when it has nothing left to do. */
export function nextStep(view: JobView): Step | null {
  if (view.evidence.some((item) => item.final && item.ok)) return null;
  const job = deskJobSchema.parse(view.job.data);
  if (job.family === "A") return vetPlan(job, view.evidence);
  if (job.family === "D") return reviewPlan(job, view.evidence);
  if (job.family === "C") return placePlan(job, view.evidence);
  if (job.family === "F") return guardedPlan(job, view.evidence);
  if (job.family === "G") return providePlan(job, view.evidence);
  return job.family === "B" ? executionPlan(job, view.evidence) : capacityPlan(job, view.evidence);
}

export class ScriptedModel implements ModelPort {
  async wake(mind: Mind, view: JobView): Promise<boolean> {
    return nextStep(view)?.role === mind.role;
  }

  async act(mind: Mind, view: JobView): Promise<unknown> {
    const step = nextStep(view);
    if (step === null || step.role !== mind.role) throw new Error(`${mind.id} has nothing to do at step ${view.step}`);
    return step.input;
  }

  async mutate(parent: Mind, _context: BirthContext): Promise<string> {
    return parent.genome;
  }

  async amend(source: Mind, _context: BirthContext): Promise<string> {
    return source.genome;
  }
}

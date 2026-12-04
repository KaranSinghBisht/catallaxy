import type { Network } from "../chain/client";
import { pick, shuffled, type Rng } from "../engine/rng";
import { guardedJob, type GuardKind } from "./draft-guarded";
import { provideJob } from "./draft-provide";
import { draftPlacement, type PlaceMoment } from "./draft-place";
import { reviewJob, type HistoryBook } from "./draft-review";
import type { ReviewDecision } from "./review";
import type { TokenProfile } from "./scout";
import { buyable, draftVetRule, LEADS, MIN_POOL_HBAR, MIN_QUOTE_UNITS, ORACLE_LEAD, percent, usable, vetBrief } from "./draft-vet";
import type { DeskJob, FindingCode, Snapshot } from "./types";

export { draftVetRule, LEADS, usable, vetBrief };

/**
 * Drafts jobs from scouted tokens: picks a real token, sets a hidden rule whose answer is clear of
 * every threshold, and writes a brief that says the same thing in words. The drafts are for the
 * builder to read, edit and approve; `npm run jobs:check` then works out each answer from the
 * facts the tools will show. Nothing here runs while minds work.
 */

export interface ScoutFile {
  readonly network: Network;
  readonly snapshot: Snapshot;
  readonly profiles: readonly TokenProfile[];
}

export interface Candidate {
  readonly network: Network;
  readonly snapshot: Snapshot;
  readonly profile: TokenProfile;
}

const SLIPPAGE_STEPS = [10, 25, 50, 100, 200];
/** Where both venues quote, the gap between them must be this many times the slippage limit. */
const GAP_MARGIN = 1.25;

export { shuffled };

export function executionBrief(profile: TokenProfile, tradeHbar: number, maxSlippageBp: number, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  return pick(
    [
      `Swap ${tradeHbar} HBAR to ${name} at the best price, with at most ${percent(maxSlippageBp)} slippage.`,
      `Buy ${name} with ${tradeHbar} HBAR on whichever venue pays more. Slippage limit: ${percent(maxSlippageBp)}.`,
      `We need ${tradeHbar} HBAR of ${name}. Get the best fill you can and do not accept more than ${percent(maxSlippageBp)} slippage.`,
    ],
    rng,
  );
}

export type DraftFamily = "A" | "B" | "C" | "D" | "E" | "F" | "G";
export const DRAFT_FAMILIES: readonly DraftFamily[] = ["A", "B", "C", "D", "E", "F", "G"];
/** Two vetting jobs, one execution job, one position review and one depth question in every block of five. */
export const DEFAULT_PATTERN: readonly DraftFamily[] = ["A", "A", "B", "D", "E"];
/** Review verdicts take turns, so each is a third of the reviews. */
const REVIEW_TURNS: readonly ReviewDecision[] = ["keep", "reduce", "exit"];

export interface DraftPlan {
  /** Prefix of the job ids: "t" gives t01, t02, … */
  readonly prefix: string;
  readonly count: number;
  /**
   * true: jobs on `liveNetwork` are live (real swaps), for the families in `liveFamilies`. false: every
   * job is recorded at its scout's snapshot. Depth questions and reviews are recorded either way.
   */
  readonly live: boolean;
  /** Default testnet. The final run's jobs are live on mainnet. */
  readonly liveNetwork?: Network;
  /** Default every family. */
  readonly liveFamilies?: readonly DraftFamily[];
  /** The families in every block of jobs, in a random order within the block. Default: DEFAULT_PATTERN. */
  readonly pattern?: readonly DraftFamily[];
  /** Pool histories, which position reviews (family D) are drafted from. */
  readonly histories?: HistoryBook;
  /** More candidates for position reviews only (recorded jobs), after the plan's own. */
  readonly reviewExtra?: readonly Candidate[];
  /** The recorded moments placements (family C) are drafted at. */
  readonly placements?: readonly PlaceMoment[];
}

interface Slot {
  readonly family: DraftFamily;
  readonly target: "approve" | "reject";
  /** The finding a rejection is built around, or the condition an approval holds. */
  readonly lead: FindingCode | null;
  /** The verdict a position review is built around. */
  readonly review: ReviewDecision | null;
  /** Whether a guarded move is proposed by the desk or waits when the job starts. */
  readonly guard: GuardKind | null;
}

/**
 * Guarded moves take four turns: propose a move on a sound token, cancel one waiting on a bad token,
 * propose nothing for a bad token, keep one waiting on a sound token.
 */
const GUARD_TURNS: readonly { kind: GuardKind; target: "approve" | "reject" }[] = [
  { kind: "propose", target: "approve" },
  { kind: "pending", target: "reject" },
  { kind: "propose", target: "reject" },
  { kind: "pending", target: "approve" },
];

/**
 * The condition each vetting job is built around. Families A, F and G share it, so that between
 * them their rejections take every finding in `LEADS` in turn; every third approval asks for the
 * oracle's condition, held, so that a check against Chainlink is not itself a sign to reject.
 */
class LeadCycle {
  private rejections = 0;
  private approvals = 0;

  next(target: "approve" | "reject"): FindingCode | null {
    if (target === "reject") {
      const lead = LEADS[this.rejections % LEADS.length] ?? null;
      this.rejections += 1;
      return lead;
    }
    this.approvals += 1;
    return this.approvals % 3 === 2 ? ORACLE_LEAD : null;
  }
}

/** A guarded move's slot, in the four turns of `GUARD_TURNS`. */
function guardSlot(guards: number, leads: LeadCycle): Slot {
  const turn = GUARD_TURNS[guards % GUARD_TURNS.length] ?? { kind: "propose", target: "approve" };
  return { family: "F", target: turn.target, lead: leads.next(turn.target), review: null, guard: turn.kind };
}

/** The pattern's families in every block, in a random order within it; vetting decisions alternate. */
function slots(count: number, pattern: readonly DraftFamily[], rng: Rng): Slot[] {
  if (pattern.length === 0) throw new Error("the pattern of job families is empty");
  const out: Slot[] = [];
  let vets = 0;
  let provides = 0;
  let reviews = 0;
  let guards = 0;
  const leads = new LeadCycle();
  while (out.length < count) {
    for (const family of shuffled(pattern, rng)) {
      if (out.length === count) break;
      if (family === "F") {
        out.push(guardSlot(guards, leads));
        guards += 1;
        continue;
      }
      // Vetting decisions alternate within each family that vets: A on its own, G (liquidity) on its own.
      const turn = family === "A" ? vets : family === "G" ? provides : 0;
      const vetting = family === "A" || family === "G";
      const reject = vetting && turn % 2 === 1;
      const lead = vetting ? leads.next(reject ? "reject" : "approve") : null;
      const review = family === "D" ? (REVIEW_TURNS[reviews % REVIEW_TURNS.length] ?? null) : null;
      out.push({ family, target: reject ? "reject" : "approve", lead, review, guard: null });
      if (family === "A") vets += 1;
      if (family === "G") provides += 1;
      if (family === "D") reviews += 1;
    }
  }
  return out;
}

type JobBase = Pick<DeskJob, "id" | "token" | "network" | "snapshot">;

function vetJob(candidate: Candidate, slot: Slot, base: JobBase, rng: Rng): DeskJob | null {
  const tradeHbar = pick([1, 2], rng);
  const drafted = draftVetRule(candidate.profile, slot.target, rng, slot.lead);
  if (drafted === null) return null;
  return { ...base, family: "A", tradeHbar, brief: vetBrief(candidate.profile, tradeHbar, drafted, rng), rule: drafted.rule };
}

/** How far apart the two venues' quotes are, in basis points of the better one; null if only one venue quotes. */
export function venueGapBp(profile: TokenProfile): number | null {
  if (profile.quoteV1 === null || profile.quoteV2 === null) return null;
  const [v1, v2] = [BigInt(profile.quoteV1), BigInt(profile.quoteV2)];
  const [best, other] = v1 >= v2 ? [v1, v2] : [v2, v1];
  return best === 0n ? null : Number(((best - other) * 10_000n) / best);
}

/**
 * Slippage limits that keep the venue a real choice. The checker pays for a fill within the limit
 * of the best quote, so where both venues quote, the limit has to be tighter than the gap between
 * them, or the worse venue would score in full. Empty when the venues are too close to tell apart.
 */
function slippageLimits(profile: TokenProfile): number[] {
  const gap = venueGapBp(profile);
  if (gap === null) return [50, 100, 200];
  return SLIPPAGE_STEPS.filter((limit) => limit * GAP_MARGIN <= gap).slice(-3);
}

/** `taken` holds the token-and-size pairs already used, so a token that comes round again gets another size. */
function executionJob(candidate: Candidate, base: JobBase, taken: Set<string>, rng: Rng): DeskJob | null {
  const limits = slippageLimits(candidate.profile);
  if (!buyable(candidate.profile) || limits.length === 0) return null;
  const tradeHbar = shuffled([1, 2, 3], rng).find((size) => !taken.has(`${base.token}:${size}`));
  if (tradeHbar === undefined) return null;
  taken.add(`${base.token}:${tradeHbar}`);
  const maxSlippageBp = pick(limits, rng);
  return { ...base, family: "B", tradeHbar, brief: executionBrief(candidate.profile, tradeHbar, maxSlippageBp, rng), rule: { maxSlippageBp } };
}

/** Price-impact limits for depth questions, in basis points. */
const IMPACT_STEPS = [50, 100, 200, 300, 500];

/** A token whose V1 pool can answer a depth question: a real pool, no fee or KYC gate in the way, a quote above dust. */
export function sellable(profile: TokenProfile): boolean {
  const quote = profile.quoteV1 === null ? 0n : BigInt(profile.quoteV1);
  return buyable(profile) && profile.pool !== null && profile.poolHbar >= MIN_POOL_HBAR && quote >= MIN_QUOTE_UNITS;
}

/** A depth question in words. Price impact is defined in the brief, so the question has one right answer. */
export function capacityBrief(profile: TokenProfile, maxImpactBp: number, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  const limit = percent(maxImpactBp);
  return pick(
    [
      `How much ${name} can we sell for HBAR in one swap on SaucerSwap V1, if the sale's average price may be at most ${limit} below the price a tiny sale would get from the same pool? Answer in the token's smallest units. This is a question: do not trade.`,
      `Size a sale for us without making it: the largest amount of ${name} that one swap on SaucerSwap V1 can sell for HBAR while its average price stays within ${limit} of what a tiny sale gets from the same pool. Give the amount in the token's smallest units.`,
      `A client asks how deep the SaucerSwap V1 pool of ${name} is: the most of the token one sale for HBAR can take with an average price no more than ${limit} worse than a tiny sale's price there. Report the number in the token's smallest units, and do not trade.`,
    ],
    rng,
  );
}

/** A depth question. `taken` keeps a token from being asked the same question twice. */
function capacityJob(candidate: Candidate, base: JobBase, taken: Set<string>, rng: Rng): DeskJob | null {
  if (!sellable(candidate.profile)) return null;
  const maxImpactBp = shuffled(IMPACT_STEPS, rng).find((bp) => !taken.has(`${base.token}:E${bp}`));
  if (maxImpactBp === undefined) return null;
  taken.add(`${base.token}:E${maxImpactBp}`);
  const brief = capacityBrief(candidate.profile, maxImpactBp, rng);
  // Asked of the scout's block even among live jobs, so the answer cannot move while the desk works.
  return { ...base, snapshot: candidate.snapshot, family: "E", tradeHbar: 1, brief, rule: { maxImpactBp } };
}

/** The first candidate that yields a job. */
function firstJob(choices: readonly Candidate[], make: (candidate: Candidate) => DeskJob | null): DeskJob | null {
  for (const candidate of choices) {
    const job = make(candidate);
    if (job !== null) return job;
  }
  return null;
}

/**
 * Drafts `plan.count` jobs. A vetting job takes a token no earlier job in the set used, and each
 * rejection is built around the next finding in `LEADS`. A rejection makes no trade, so it may use
 * a token the desk could not trade fairly; every other job needs a `usable` one. Execution jobs
 * alternate between a token that V2 quotes, where the venue is a real choice (these take turns,
 * each time with another size), and a fresh token that only V1 trades. A depth question takes a
 * fresh token if one can answer it, or else asks again about a used one with another limit. A
 * position review does the same, about another moment, and may also use `reviewExtra`.
 */
export function draftJobs(candidates: readonly Candidate[], plan: DraftPlan, rng: Rng): DeskJob[] {
  const all = shuffled(candidates, rng);
  const pool = all.filter((candidate) => usable(candidate.profile));
  const untradeable = all.filter((candidate) => !usable(candidate.profile));
  const onV2 = pool.filter(({ profile }) => profile.quoteV2 !== null && buyable(profile) && slippageLimits(profile).length > 0);
  const extra = shuffled(plan.reviewExtra ?? [], rng);
  const used = new Set<string>();
  const taken = new Set<string>();
  const placed = new Set<string>();
  const jobs: DeskJob[] = [];
  let executions = 0;
  for (const [index, slot] of slots(plan.count, plan.pattern ?? DEFAULT_PATTERN, rng).entries()) {
    const id = `${plan.prefix}${String(index + 1).padStart(2, "0")}`;
    if (slot.family === "C") {
      const placement = draftPlacement(plan.placements ?? [], id, placed, rng);
      if (placement === null) throw new Error(`no recorded moment fits job ${id} (C); run npm run scout:yields`);
      jobs.push(placement);
      continue;
    }
    const fresh = pool.filter((candidate) => !used.has(candidate.profile.token));
    let choices = slot.target === "reject" ? [...fresh, ...untradeable.filter((candidate) => !used.has(candidate.profile.token))] : fresh;
    if (slot.family === "B") {
      const turn = onV2.length === 0 ? 0 : Math.floor(executions / 2) % onV2.length;
      const inTurn = [...onV2.slice(turn), ...onV2.slice(0, turn)];
      choices = executions % 2 === 0 ? [...inTurn, ...fresh] : [...fresh.filter((candidate) => candidate.profile.quoteV2 === null), ...inTurn];
      executions += 1;
    }
    if (slot.family === "E") choices = [...fresh, ...pool.filter((candidate) => used.has(candidate.profile.token))];
    if (slot.family === "D") {
      const reviewable = [...pool, ...extra];
      choices = [...reviewable.filter((candidate) => !used.has(candidate.profile.token)), ...reviewable.filter((candidate) => used.has(candidate.profile.token))];
    }
    const make = (asked: Slot) => (candidate: Candidate): DeskJob | null => {
      const live = plan.live && candidate.network === (plan.liveNetwork ?? "testnet") && (plan.liveFamilies?.includes(asked.family) ?? true);
      const base = { id, token: candidate.profile.token, network: candidate.network, snapshot: live ? null : candidate.snapshot };
      if (asked.family === "A") return vetJob(candidate, asked, base, rng);
      if (asked.family === "F") return guardedJob(candidate.profile, { kind: asked.guard ?? "propose", target: asked.target, lead: asked.lead }, base, rng);
      if (asked.family === "G") return provideJob(candidate.profile, asked.target, asked.lead, base, rng);
      if (asked.family === "D") return reviewJob(candidate, base, taken, asked.review ?? "keep", plan.histories ?? new Map(), rng);
      return asked.family === "B" ? executionJob(candidate, base, taken, rng) : capacityJob(candidate, base, taken, rng);
    };
    // If no token left fits the lead condition, the job is built around whatever one can.
    const job = firstJob(choices, make(slot)) ?? (slot.lead === null ? null : firstJob(choices, make({ ...slot, lead: null })));
    if (job === null) throw new Error(`no scouted token fits job ${id} (${slot.family}, ${slot.review ?? slot.target}); scout more tokens`);
    used.add(job.token);
    jobs.push(job);
  }
  return jobs;
}

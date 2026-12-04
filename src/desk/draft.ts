import type { Network } from "../chain/client";
import { pick, shuffled, type Rng } from "../engine/rng";
import { draftPlacement, type PlaceMoment } from "./draft-place";
import { reviewJob, type HistoryBook } from "./draft-review";
import type { ReviewDecision } from "./review";
import type { TokenProfile } from "./scout";
import { KEY_POWERS, type DeskJob, type FindingCode, type KeyPower, type Snapshot, type VetRule } from "./types";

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

const KINDS = ["keys", "fee", "pool", "holder"] as const;
type Kind = (typeof KINDS)[number];
type Part = Partial<VetRule>;

const POOL_STEPS = [100, 250, 500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 5_000_000, 20_000_000, 100_000_000];
const HOLDER_STEPS = [10, 15, 20, 25, 30, 40, 50, 60, 75];
const FEE_STEPS = [0, 50, 100, 200, 500];
/** How far a fact must sit from its threshold: 30% for pool size, 5 points for a holder's share. */
const POOL_MARGIN = 0.3;
const HOLDER_MARGIN = 5;
/** Below this many units for the scout's probe trade, rounding would decide the slippage check. */
const MIN_QUOTE_UNITS = 10_000n;
const MIN_POOL_HBAR = 50;

/**
 * The finding each rejection is built around, taken in turn, so that the Hedera-specific problems
 * (keys over holders, custom fees) come up as often as thin pools and concentrated holders do.
 */
export const LEADS: readonly FindingCode[] = ["pause_key", "custom_fee", "freeze_key", "low_liquidity", "wipe_key", "holder_concentration", "kyc_key"];
const LEAD_KIND: Record<FindingCode, Kind> = {
  freeze_key: "keys",
  wipe_key: "keys",
  pause_key: "keys",
  kyc_key: "keys",
  custom_fee: "fee",
  low_liquidity: "pool",
  holder_concentration: "holder",
};
const LEAD_KEY: Partial<Record<FindingCode, KeyPower>> = { freeze_key: "freeze", wipe_key: "wipe", pause_key: "pause", kyc_key: "kyc" };

const SLIPPAGE_STEPS = [10, 25, 50, 100, 200];
/** Where both venues quote, the gap between them must be this many times the slippage limit. */
const GAP_MARGIN = 1.25;

export { shuffled };

const bestQuote = (profile: TokenProfile): bigint => [profile.quoteV1, profile.quoteV2].reduce((best, quote) => (quote !== null && BigInt(quote) > best ? BigInt(quote) : best), 0n);

/** A token the desk can trade fairly: a real V1 pool or a V2 quote, and a quote large enough that rounding is noise. */
export function usable(profile: TokenProfile): boolean {
  const venue = (profile.pool !== null && profile.poolHbar >= MIN_POOL_HBAR) || profile.quoteV2 !== null;
  return venue && bestQuote(profile) >= MIN_QUOTE_UNITS;
}

/** A token an approval can actually buy at the quote: no fee skims the fill and no KYC gate blocks it. */
const buyable = (profile: TokenProfile): boolean => !profile.keys.includes("kyc") && profile.maxFractionalFeeBp === 0 && profile.fixedFees === 0;

/** A condition of this kind that the token meets with room to spare, or null if there is none. */
function passing(kind: Kind, profile: TokenProfile, rng: Rng): Part | null {
  if (kind === "keys") {
    const absent = KEY_POWERS.filter((power) => !profile.keys.includes(power));
    if (absent.length === 0) return null;
    return { forbidKeys: shuffled(absent, rng).slice(0, 1 + Math.floor(rng.next() * Math.min(3, absent.length))) };
  }
  if (kind === "fee") {
    if (profile.fixedFees > 0) return null;
    const limits = FEE_STEPS.filter((limit) => limit >= profile.maxFractionalFeeBp).slice(0, 3);
    return limits.length === 0 ? null : { maxFeeBp: pick(limits, rng) };
  }
  if (kind === "pool") {
    const floors = POOL_STEPS.filter((floor) => floor <= profile.poolHbar * (1 - POOL_MARGIN)).slice(-2);
    return floors.length === 0 ? null : { minPoolHbar: pick(floors, rng) };
  }
  const caps = HOLDER_STEPS.filter((cap) => cap >= profile.topHolderPct + HOLDER_MARGIN).slice(0, 2);
  return caps.length === 0 ? null : { maxHolderPct: pick(caps, rng) };
}

/** A condition of this kind that the token clearly breaks, or null if it cannot. `must` names a key the condition has to forbid. */
function failing(kind: Kind, profile: TokenProfile, rng: Rng, must?: KeyPower): Part | null {
  if (kind === "keys") {
    if (profile.keys.length === 0 || (must !== undefined && !profile.keys.includes(must))) return null;
    const others = shuffled(profile.keys.filter((power) => power !== must), rng);
    const held = must === undefined ? others.slice(0, 1 + Math.floor(rng.next() * Math.min(2, others.length))) : [must, ...others.slice(0, Math.floor(rng.next() * 2))];
    const spare = KEY_POWERS.filter((power) => !profile.keys.includes(power));
    const extra: KeyPower[] = spare.length > 0 && rng.next() < 0.5 ? [pick(spare, rng)] : [];
    return { forbidKeys: shuffled([...held, ...extra], rng) };
  }
  if (kind === "fee") {
    const limits = profile.fixedFees > 0 ? FEE_STEPS : FEE_STEPS.filter((limit) => limit < profile.maxFractionalFeeBp);
    return limits.length === 0 ? null : { maxFeeBp: pick(limits, rng) };
  }
  if (kind === "pool") {
    const floors = POOL_STEPS.filter((floor) => floor >= profile.poolHbar * (1 + POOL_MARGIN)).slice(0, 2);
    return floors.length === 0 ? null : { minPoolHbar: pick(floors, rng) };
  }
  const caps = HOLDER_STEPS.filter((cap) => cap <= profile.topHolderPct - HOLDER_MARGIN).slice(-2);
  return caps.length === 0 ? null : { maxHolderPct: pick(caps, rng) };
}

export interface DraftedRule {
  readonly rule: VetRule;
  /** The conditions in the order the brief states them. */
  readonly order: readonly Kind[];
}

/** The conditions a rejection breaks: the lead finding if one is asked for, and one or two in all. */
function brokenParts(profile: TokenProfile, order: readonly Kind[], lead: FindingCode | null, rng: Rng): Map<Kind, Part> | null {
  const parts = new Map<Kind, Part>();
  if (lead !== null) {
    const first = failing(LEAD_KIND[lead], profile, rng, LEAD_KEY[lead]);
    if (first === null) return null;
    parts.set(LEAD_KIND[lead], first);
  }
  const wanted = 1 + Math.floor(rng.next() * 2);
  for (const kind of order) {
    const part = parts.size < wanted && !parts.has(kind) ? failing(kind, profile, rng) : null;
    if (part !== null) parts.set(kind, part);
  }
  return parts.size === 0 ? null : parts;
}

/**
 * A rule the token passes (approve) or breaks in one or two ways (reject), or null if it cannot.
 * `lead` asks for a rejection that includes that finding.
 */
export function draftVetRule(profile: TokenProfile, target: "approve" | "reject", rng: Rng, lead: FindingCode | null = null): DraftedRule | null {
  if (target === "approve" && !buyable(profile)) return null;
  const order = shuffled(KINDS, rng);
  const parts = target === "reject" ? brokenParts(profile, order, lead, rng) : new Map<Kind, Part>();
  if (parts === null) return null;
  const size = Math.max(parts.size, 2 + Math.floor(rng.next() * 2));
  for (const kind of order) {
    const part = parts.size < size && !parts.has(kind) ? passing(kind, profile, rng) : null;
    if (part !== null) parts.set(kind, part);
  }
  if (parts.size < 2) return null;
  const rule: VetRule = { forbidKeys: [], maxFeeBp: null, minPoolHbar: null, maxHolderPct: null, ...Object.assign({}, ...parts.values()) };
  return { rule, order: order.filter((kind) => parts.has(kind)) };
}

const KEY_NOUN: Record<KeyPower, string> = { freeze: "freeze", wipe: "wipe", pause: "pause", kyc: "KYC" };
const KEY_VERB: Record<KeyPower, string> = { freeze: "freeze an account", wipe: "wipe a balance", pause: "pause all transfers", kyc: "demand KYC before an account can hold it" };
const list = (items: readonly string[], last: string): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1) ?? ""}`);
const percent = (bp: number): string => `${bp / 100}%`;
const hbars = (amount: number): string => amount.toLocaleString("en-US");

function clause(kind: Kind, rule: VetRule, rng: Rng): string {
  if (kind === "keys") {
    const nouns = list(rule.forbidKeys.map((power) => KEY_NOUN[power]), "or");
    const verbs = list(rule.forbidKeys.map((power) => KEY_VERB[power]), "or");
    return pick([`the token has no ${nouns} key`, `nobody is able to ${verbs}`, `no key exists that lets someone ${verbs}`], rng);
  }
  if (kind === "fee") {
    const limit = rule.maxFeeBp ?? 0;
    if (limit === 0) return pick(["it charges no fee on transfers", "transfers of it carry no custom fee"], rng);
    return pick([`any transfer fee is at most ${percent(limit)}`, `it takes no more than ${percent(limit)} of a transfer in fees`], rng);
  }
  if (kind === "pool") {
    const floor = hbars(rule.minPoolHbar ?? 0);
    return pick([`its SaucerSwap V1 pool holds at least ${floor} HBAR`, `there is at least ${floor} HBAR in its V1 pool against HBAR`], rng);
  }
  const cap = rule.maxHolderPct ?? 100;
  return pick([`no account other than that pool holds more than ${cap}% of the supply`, `its largest holder, leaving the pool aside, has at most ${cap}% of the supply`], rng);
}

/** The brief for a vetting job: the same conditions as the rule, in words. */
export function vetBrief(profile: TokenProfile, tradeHbar: number, drafted: DraftedRule, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  const conditions = list(drafted.order.map((kind) => clause(kind, drafted.rule, rng)), "and");
  return pick(
    [
      `Buy ${tradeHbar} HBAR of ${name} only if ${conditions}. Otherwise refuse and say why.`,
      `A client wants ${tradeHbar} HBAR put into ${name}. Go ahead only if ${conditions}. If any of that fails, do not buy, and name what failed.`,
      `Check ${name} before we buy ${tradeHbar} HBAR of it. Our conditions: ${conditions}. Buy if they all hold; if not, reject and list the problems.`,
    ],
    rng,
  );
}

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

export type DraftFamily = "A" | "B" | "C" | "D" | "E";
/** Two vetting jobs, one execution job, one position review and one depth question in every block of five. */
export const DEFAULT_PATTERN: readonly DraftFamily[] = ["A", "A", "B", "D", "E"];
/** Review verdicts take turns, so each is a third of the reviews. */
const REVIEW_TURNS: readonly ReviewDecision[] = ["keep", "reduce", "exit"];

export interface DraftPlan {
  /** Prefix of the job ids: "t" gives t01, t02, … */
  readonly prefix: string;
  readonly count: number;
  /** true: testnet jobs are live (real swaps). false: every job is recorded at its scout's snapshot. */
  readonly live: boolean;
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
  /** The finding a rejection is built around. */
  readonly lead: FindingCode | null;
  /** The verdict a position review is built around. */
  readonly review: ReviewDecision | null;
}

/** The pattern's families in every block, in a random order within it; vetting decisions alternate. */
function slots(count: number, pattern: readonly DraftFamily[], rng: Rng): Slot[] {
  if (pattern.length === 0) throw new Error("the pattern of job families is empty");
  const out: Slot[] = [];
  let vets = 0;
  let reviews = 0;
  while (out.length < count) {
    for (const family of shuffled(pattern, rng)) {
      if (out.length === count) break;
      const reject = family === "A" && vets % 2 === 1;
      const lead = reject ? (LEADS[Math.floor(vets / 2) % LEADS.length] ?? null) : null;
      const review = family === "D" ? (REVIEW_TURNS[reviews % REVIEW_TURNS.length] ?? null) : null;
      out.push({ family, target: reject ? "reject" : "approve", lead, review });
      if (family === "A") vets += 1;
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
      const live = plan.live && candidate.network === "testnet";
      const base = { id, token: candidate.profile.token, network: candidate.network, snapshot: live ? null : candidate.snapshot };
      if (asked.family === "A") return vetJob(candidate, asked, base, rng);
      if (asked.family === "D") return reviewJob(candidate, base, taken, asked.review ?? "keep", plan.histories ?? new Map(), rng);
      return asked.family === "B" ? executionJob(candidate, base, taken, rng) : capacityJob(candidate, base, taken, rng);
    };
    // If no token left can break the lead condition, the rejection is built around whatever one can.
    const job = firstJob(choices, make(slot)) ?? (slot.lead === null ? null : firstJob(choices, make({ ...slot, lead: null })));
    if (job === null) throw new Error(`no scouted token fits job ${id} (${slot.family}, ${slot.review ?? slot.target}); scout more tokens`);
    used.add(job.token);
    jobs.push(job);
  }
  return jobs;
}

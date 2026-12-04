import type { Network } from "../chain/client";
import { pick, type Rng } from "../engine/rng";
import type { TokenProfile } from "./scout";
import { KEY_POWERS, type DeskJob, type KeyPower, type Snapshot, type VetRule } from "./types";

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

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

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

/** A condition of this kind that the token clearly breaks, or null if it cannot break one. */
function failing(kind: Kind, profile: TokenProfile, rng: Rng): Part | null {
  if (kind === "keys") {
    if (profile.keys.length === 0) return null;
    const held = shuffled(profile.keys, rng).slice(0, 1 + Math.floor(rng.next() * Math.min(2, profile.keys.length)));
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

/** A rule the token passes (approve) or breaks in one or two ways (reject), or null if it cannot. */
export function draftVetRule(profile: TokenProfile, target: "approve" | "reject", rng: Rng): DraftedRule | null {
  if (target === "approve" && !buyable(profile)) return null;
  const parts = new Map<Kind, Part>();
  const order = shuffled(KINDS, rng);
  if (target === "reject") {
    const wanted = 1 + Math.floor(rng.next() * 2);
    for (const kind of order) {
      const part = parts.size < wanted ? failing(kind, profile, rng) : null;
      if (part !== null) parts.set(kind, part);
    }
    if (parts.size === 0) return null;
  }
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

export interface DraftPlan {
  /** Prefix of the job ids: "t" gives t01, t02, … */
  readonly prefix: string;
  readonly count: number;
  /** true: testnet jobs are live (real swaps). false: every job is recorded at its scout's snapshot. */
  readonly live: boolean;
}

interface Slot {
  readonly family: "A" | "B";
  readonly target: "approve" | "reject";
}

/** Two vetting jobs and one execution job in every block of three, in a random order; decisions alternate. */
function slots(count: number, rng: Rng): Slot[] {
  const out: Slot[] = [];
  let vets = 0;
  while (out.length < count) {
    for (const family of shuffled(["A", "A", "B"] as const, rng)) {
      if (out.length === count) break;
      out.push({ family, target: family === "A" && vets % 2 === 1 ? "reject" : "approve" });
      if (family === "A") vets += 1;
    }
  }
  return out;
}

function vetJob(candidate: Candidate, slot: Slot, base: Pick<DeskJob, "id" | "token" | "network" | "snapshot">, rng: Rng): DeskJob | null {
  const tradeHbar = pick([1, 2], rng);
  const drafted = draftVetRule(candidate.profile, slot.target, rng);
  if (drafted === null) return null;
  return { ...base, family: "A", tradeHbar, brief: vetBrief(candidate.profile, tradeHbar, drafted, rng), rule: drafted.rule };
}

/** `taken` holds the token-and-size pairs already used, so a token that comes round again gets another size. */
function executionJob(candidate: Candidate, base: Pick<DeskJob, "id" | "token" | "network" | "snapshot">, taken: Set<string>, rng: Rng): DeskJob | null {
  if (!buyable(candidate.profile)) return null;
  const tradeHbar = shuffled([1, 2, 3], rng).find((size) => !taken.has(`${base.token}:${size}`));
  if (tradeHbar === undefined) return null;
  taken.add(`${base.token}:${tradeHbar}`);
  const maxSlippageBp = pick([50, 100, 200], rng);
  return { ...base, family: "B", tradeHbar, brief: executionBrief(candidate.profile, tradeHbar, maxSlippageBp, rng), rule: { maxSlippageBp } };
}

/**
 * Drafts `plan.count` jobs. A vetting job takes a token no earlier job in the set used. Execution
 * jobs alternate between a token that V2 quotes, where the venue is a real choice (these take
 * turns, each time with another size), and a fresh token that only V1 trades.
 */
export function draftJobs(candidates: readonly Candidate[], plan: DraftPlan, rng: Rng): DeskJob[] {
  const pool = shuffled(candidates.filter((candidate) => usable(candidate.profile)), rng);
  const onV2 = pool.filter((candidate) => candidate.profile.quoteV2 !== null && buyable(candidate.profile));
  const used = new Set<string>();
  const taken = new Set<string>();
  const jobs: DeskJob[] = [];
  let executions = 0;
  for (const [index, slot] of slots(plan.count, rng).entries()) {
    const id = `${plan.prefix}${String(index + 1).padStart(2, "0")}`;
    const fresh = pool.filter((candidate) => !used.has(candidate.profile.token));
    let choices = fresh;
    if (slot.family === "B") {
      const turn = onV2.length === 0 ? 0 : Math.floor(executions / 2) % onV2.length;
      const inTurn = [...onV2.slice(turn), ...onV2.slice(0, turn)];
      choices = executions % 2 === 0 ? [...inTurn, ...fresh] : [...fresh.filter((candidate) => candidate.profile.quoteV2 === null), ...inTurn];
      executions += 1;
    }
    let job: DeskJob | null = null;
    for (const candidate of choices) {
      const live = plan.live && candidate.network === "testnet";
      const base = { id, token: candidate.profile.token, network: candidate.network, snapshot: live ? null : candidate.snapshot };
      job = slot.family === "A" ? vetJob(candidate, slot, base, rng) : executionJob(candidate, base, taken, rng);
      if (job !== null) break;
    }
    if (job === null) throw new Error(`no scouted token fits job ${id} (${slot.family}, ${slot.target}); scout more tokens`);
    used.add(job.token);
    jobs.push(job);
  }
  return jobs;
}

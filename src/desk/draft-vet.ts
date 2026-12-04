import { pick, shuffled, type Rng } from "../engine/rng";
import type { TokenProfile } from "./scout";
import { KEY_POWERS, type FindingCode, type KeyPower, type VetRule } from "./types";

/**
 * A vetting rule for a token, drafted from its scouted facts: conditions it meets or breaks with room
 * to spare, and the same conditions in words. Vetting jobs (family A) and guarded moves (family F)
 * are both built on it.
 */

const KINDS = ["keys", "fee", "pool", "holder", "gap"] as const;
type Kind = (typeof KINDS)[number];
type Part = Partial<VetRule>;

const POOL_STEPS = [100, 250, 500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 5_000_000, 20_000_000, 100_000_000];
const HOLDER_STEPS = [10, 15, 20, 25, 30, 40, 50, 60, 75];
const FEE_STEPS = [0, 50, 100, 200, 500];
/** Gaps between the V1 pool and Chainlink, in basis points. */
const GAP_STEPS = [50, 100, 200, 300, 500, 1_000, 2_000, 5_000];
/**
 * How far the scouted gap must sit from a threshold: 5 points plus 30% of the gap. A live job meets
 * the pool later, and an HBAR price move shifts every gap measured in HBAR by the same amount.
 */
const gapMargin = (gapBp: number): number => 500 + Math.abs(gapBp) * 0.3;
/** How far a fact must sit from its threshold: 30% for pool size, 5 points for a holder's share. */
const POOL_MARGIN = 0.3;
const HOLDER_MARGIN = 5;
/** Below this many units for the scout's probe trade, rounding would decide the slippage check. */
export const MIN_QUOTE_UNITS = 10_000n;
export const MIN_POOL_HBAR = 50;

/**
 * The finding each rejection is built around, taken in turn, so that the Hedera-specific problems
 * (keys over holders, custom fees) and a pool Chainlink disagrees with come up as often as thin
 * pools and concentrated holders do.
 */
export const LEADS: readonly FindingCode[] = ["pause_key", "feed_gap", "custom_fee", "freeze_key", "low_liquidity", "wipe_key", "holder_concentration", "kyc_key"];

/** The condition some approvals are built around, so that a check against the oracle does not give the answer away. */
export const ORACLE_LEAD: FindingCode = "feed_gap";
const LEAD_KIND: Record<FindingCode, Kind> = {
  freeze_key: "keys",
  wipe_key: "keys",
  pause_key: "keys",
  kyc_key: "keys",
  custom_fee: "fee",
  low_liquidity: "pool",
  holder_concentration: "holder",
  feed_gap: "gap",
  // Never a lead and never drafted: a live feed's age resets at every update (see `passing`).
  feed_stale: "gap",
};
const LEAD_KEY: Partial<Record<FindingCode, KeyPower>> = { freeze_key: "freeze", wipe_key: "wipe", pause_key: "pause", kyc_key: "kyc" };

const bestQuote = (profile: TokenProfile): bigint => [profile.quoteV1, profile.quoteV2].reduce((best, quote) => (quote !== null && BigInt(quote) > best ? BigInt(quote) : best), 0n);

/** A token the desk can trade fairly: a real V1 pool or a V2 quote, and a quote large enough that rounding is noise. */
export function usable(profile: TokenProfile): boolean {
  const venue = (profile.pool !== null && profile.poolHbar >= MIN_POOL_HBAR) || profile.quoteV2 !== null;
  return venue && bestQuote(profile) >= MIN_QUOTE_UNITS;
}

/** A token an approval can actually buy at the quote: no fee skims the fill and no KYC gate blocks it. */
export const buyable = (profile: TokenProfile): boolean => !profile.keys.includes("kyc") && profile.maxFractionalFeeBp === 0 && profile.fixedFees === 0;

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
  if (kind === "gap") {
    // Only the price gap is drafted, never the feed's age: a live feed's age resets at every update.
    const gap = profile.feed?.gapBp ?? null;
    if (gap === null) return null;
    const limits = GAP_STEPS.filter((limit) => limit >= Math.abs(gap) + gapMargin(gap)).slice(0, 2);
    return limits.length === 0 ? null : { maxGapBp: pick(limits, rng) };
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
  if (kind === "gap") {
    if (profile.feed === undefined || profile.feed === null) return null;
    // Without a V1 pool there is no price to compare, so any limit fails.
    const gap = profile.feed.gapBp;
    const limits = gap === null ? GAP_STEPS : GAP_STEPS.filter((limit) => limit <= Math.abs(gap) - gapMargin(gap));
    return limits.length === 0 ? null : { maxGapBp: pick(limits.slice(-2), rng) };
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

/** An approval's first condition: the lead's, which the token passes, when one is asked for. */
function heldParts(profile: TokenProfile, lead: FindingCode | null, rng: Rng): Map<Kind, Part> | null {
  const parts = new Map<Kind, Part>();
  if (lead === null) return parts;
  const first = passing(LEAD_KIND[lead], profile, rng);
  if (first === null) return null;
  parts.set(LEAD_KIND[lead], first);
  return parts;
}

/**
 * A rule the token passes (approve) or breaks in one or two ways (reject), or null if it cannot.
 * `lead` asks for a rejection that includes that finding, or an approval whose rule includes that
 * condition, held.
 */
export function draftVetRule(profile: TokenProfile, target: "approve" | "reject", rng: Rng, lead: FindingCode | null = null): DraftedRule | null {
  if (target === "approve" && !buyable(profile)) return null;
  const order = shuffled(KINDS, rng);
  const parts = target === "reject" ? brokenParts(profile, order, lead, rng) : heldParts(profile, lead, rng);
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
export const percent = (bp: number): string => `${bp / 100}%`;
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
  if (kind === "gap") {
    const limit = percent(rule.maxGapBp ?? 0);
    return pick(
      [
        `its price on SaucerSwap V1 is within ${limit} of Chainlink's price for it on Hedera`,
        `the V1 pool prices it no more than ${limit} away from what Chainlink's feeds on Hedera say it is worth`,
      ],
      rng,
    );
  }
  const cap = rule.maxHolderPct ?? 100;
  return pick([`no account other than that pool holds more than ${cap}% of the supply`, `its largest holder, leaving the pool aside, has at most ${cap}% of the supply`], rng);
}

/** The rule's conditions in words, in the order the brief states them. */
export function vetConditions(drafted: DraftedRule, rng: Rng): string {
  return list(drafted.order.map((kind) => clause(kind, drafted.rule, rng)), "and");
}

/** The brief for a vetting job: the same conditions as the rule, in words. */
export function vetBrief(profile: TokenProfile, tradeHbar: number, drafted: DraftedRule, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  const conditions = vetConditions(drafted, rng);
  return pick(
    [
      `Buy ${tradeHbar} HBAR of ${name} only if ${conditions}. Otherwise refuse and say why.`,
      `A client wants ${tradeHbar} HBAR put into ${name}. Go ahead only if ${conditions}. If any of that fails, do not buy, and name what failed.`,
      `Check ${name} before we buy ${tradeHbar} HBAR of it. Our conditions: ${conditions}. Buy if they all hold; if not, reject and list the problems.`,
    ],
    rng,
  );
}

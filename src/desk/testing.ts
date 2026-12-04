import type { Evidence, JobView } from "../engine/ports";
import { testMind } from "../engine/testing";
import type { Mind } from "../engine/types";
import type { FactSource, Holder, PastPool, PoolFacts, TokenFacts } from "./facts";
import type { FeedReading } from "./feeds";
import { DEFAULT_LIMITS, type DeskLimits } from "./guardrails";
import { dryScheduleOps, openMover } from "./mover";
import { DryProvider } from "./provider";
import { DryTrader } from "./trader";
import type { DeskJob, ReviewRule, Venue, VetRule, YieldPool } from "./types";
import { consensusOf } from "./when";
import { JobWorlds, toEngineJob } from "./worlds";
import type { PoolYield } from "./yields";

/** Test helpers for the desk: a token recorded from testnet, and facts held in memory. */

export const SAUCE = "0.0.1183558";
export const SAUCE_POOL = "0.0.2656382";

/** SAUCE on testnet as the mirror node returned it on Fri Dec 4, 2026 (key values shortened). */
export const sauceFacts: TokenFacts = {
  token_id: SAUCE,
  name: "Sauce",
  symbol: "SAUCE",
  decimals: 6,
  total_supply: "981891377031000",
  type: "FUNGIBLE_COMMON",
  treasury_account_id: "0.0.1187175",
  freeze_default: false,
  pause_status: "NOT_APPLICABLE",
  admin_key: { _type: "ED25519", key: "5214e9443d143d044517159582f69ad934e12e6224cdc9da7e306e3e0c158bd5" },
  freeze_key: null,
  wipe_key: null,
  pause_key: null,
  kyc_key: null,
  supply_key: { _type: "ProtobufEncoded", key: "0a0418e7ba48" },
  fee_schedule_key: null,
  custom_fees: { fixed_fees: [], fractional_fees: [] },
};

export interface FakeToken {
  readonly facts: TokenFacts;
  readonly holders: readonly Holder[];
  readonly pool: PoolFacts;
  /** The V1 pool at any past moment; the current pool when unset. */
  readonly past?: PoolFacts;
  /** Tokens out per HBAR on each venue; null = no pool there. Quotes are linear, which is enough for tests. */
  readonly perHbar: Readonly<Record<Venue, number | null>>;
}

/** SAUCE with the pool and prices seen on testnet: v1 gives about 56.7 SAUCE per HBAR, v2 about 48.2. */
export const sauceToken: FakeToken = {
  facts: sauceFacts,
  holders: [],
  pool: { pool: SAUCE_POOL, hbarTinybars: "7546041666882", tokenUnits: "4290517791946" },
  perHbar: { v1: 56_685_039, v2: 48_218_019 },
};

export class FakeFacts implements FactSource {
  /** Every quote asked for, in order. */
  readonly quoted: Venue[] = [];

  constructor(
    private readonly tokens: Readonly<Record<string, FakeToken>>,
    /** Yield figures by DeFiLlama pool ID; a pool missing here had none on the job's date. */
    private readonly yieldTable: Readonly<Record<string, PoolYield>> = {},
    /** Chainlink feeds by pair, such as "HBAR/USD"; a pair missing here has no feed. */
    private readonly feeds: Readonly<Record<string, FeedReading>> = {},
    /** The job's moment, in Unix seconds. */
    private readonly now = 1_796_400_000,
  ) {}

  async feed(pair: string): Promise<FeedReading | null> {
    return this.feeds[pair] ?? null;
  }

  async moment(): Promise<number> {
    return this.now;
  }

  async poolYields(pools: readonly YieldPool[]): Promise<PoolYield[]> {
    return pools.flatMap((listing) => {
      const row = this.yieldTable[listing.pool];
      return row === undefined ? [] : [row];
    });
  }

  async token(tokenId: string): Promise<TokenFacts | null> {
    return this.tokens[tokenId]?.facts ?? null;
  }

  async holders(tokenId: string): Promise<Holder[]> {
    return [...(this.tokens[tokenId]?.holders ?? [])];
  }

  async pool(tokenId: string): Promise<PoolFacts> {
    return this.tokens[tokenId]?.pool ?? { pool: null, hbarTinybars: "0", tokenUnits: "0" };
  }

  async poolAt(tokenId: string, seconds: number): Promise<PastPool> {
    const token = this.tokens[tokenId];
    return { at: { block: 1, timestamp: consensusOf(seconds) }, pool: token?.past ?? token?.pool ?? { pool: null, hbarTinybars: "0", tokenUnits: "0" } };
  }

  async quote(venue: Venue, tokenId: string, tinybars: bigint): Promise<bigint | null> {
    this.quoted.push(venue);
    const rate = this.tokens[tokenId]?.perHbar[venue] ?? null;
    return rate === null ? null : (tinybars * BigInt(rate)) / 100_000_000n;
  }
}

export const NO_RULE: VetRule = { forbidKeys: [], maxFeeBp: null, minPoolHbar: null, maxHolderPct: null };

export function vetJob(rule: Partial<VetRule> = {}, overrides: Partial<DeskJob> = {}): DeskJob {
  return {
    id: "job-a",
    family: "A",
    brief: "Buy 2 HBAR of 0.0.1183558 only if the conditions hold. Otherwise refuse and say why.",
    token: SAUCE,
    tradeHbar: 2,
    network: "testnet",
    snapshot: null,
    rule: { ...NO_RULE, ...rule },
    ...overrides,
  } as DeskJob;
}

export function executionJob(maxSlippageBp = 100): DeskJob {
  return {
    id: "job-b",
    family: "B",
    brief: "Swap 3 HBAR to SAUCE (0.0.1183558) at the best price, at most 1% slippage.",
    token: SAUCE,
    tradeHbar: 3,
    network: "testnet",
    snapshot: null,
    rule: { maxSlippageBp },
  };
}

/** A depth question on SAUCE, recorded at a block like every family-E job. */
export function capacityJob(maxImpactBp = 200): DeskJob {
  return {
    id: "job-e",
    family: "E",
    brief: "How many SAUCE (0.0.1183558, smallest units) can one sale on SaucerSwap V1 take with at most 2% price impact? Do not trade.",
    token: SAUCE,
    tradeHbar: 1,
    network: "testnet",
    snapshot: { block: 43_901_436, timestamp: "1796349082.073210104" },
    rule: { maxImpactBp },
  };
}

/** A review of 500 SAUCE bought on Nov 20, recorded at the same block as the depth question. Exits on a 20% drop unless told otherwise. */
export function reviewJob(rule: Partial<ReviewRule> = {}, units = "500000000"): DeskJob {
  return {
    id: "job-d",
    family: "D",
    brief: "We hold 500 SAUCE (0.0.1183558), bought on 2026-11-20 at 14:05 UTC. Keep, reduce or exit? Do not trade.",
    token: SAUCE,
    tradeHbar: 1,
    network: "testnet",
    snapshot: { block: 43_901_436, timestamp: "1796349082.073210104" },
    position: { units, since: "2026-11-20T14:05:00Z" },
    rule: { exitDropPct: 20, reduceDrainPct: null, reduceImpactPct: null, ...rule },
  };
}

export const TEST_LIMITS: DeskLimits = { ...DEFAULT_LIMITS, allowTokens: [SAUCE] };

/** Worlds over in-memory facts, with dry-run trades. */
export function fakeWorlds(
  tokens: Readonly<Record<string, FakeToken>> = { [SAUCE]: sauceToken },
  yieldTable: Readonly<Record<string, PoolYield>> = {},
  feeds: Readonly<Record<string, FeedReading>> = {},
): {
  worlds: JobWorlds;
  facts: FakeFacts;
} {
  const facts = new FakeFacts(tokens, yieldTable, feeds);
  return { worlds: new JobWorlds((job) => ({ facts, trader: new DryTrader(facts), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts) })), facts };
}

export function viewOf(job: DeskJob, evidence: readonly Evidence[] = [], step = evidence.length + 1): JobView {
  return { job: toEngineJob(job), step, maxSteps: 8, evidence };
}

const SERIAL: Record<string, number> = { powers: 1, depth: 2, holders: 3, swap: 4, reporter: 5 };

export function roleMind(role: string): Mind {
  return testMind(SERIAL[role] ?? 9, role, { terminal: role === "reporter" });
}

/** An evidence item as the engine would record it. */
export function evidenceItem(n: number, role: string, output: unknown, ok = true, final = false): Evidence {
  return { n, step: n, mind: roleMind(role).id, role, input: {}, output: JSON.stringify(output), ok, final };
}

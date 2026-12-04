import { z } from "zod";
import type { YieldPool } from "./types";

/**
 * Yields from DeFiLlama's public yields API. Every pool has a daily history of its TVL and yield,
 * so a job recorded at a past moment reads the figures of that day, and reads the same figures every
 * time it is played. No key is needed.
 */

const LLAMA = "https://yields.llama.fi";
const TIMEOUT_MS = 20_000;

const pointSchema = z.object({
  timestamp: z.string(),
  tvlUsd: z.number().nullable().optional(),
  apy: z.number().nullable().optional(),
  apyBase: z.number().nullable().optional(),
  apyReward: z.number().nullable().optional(),
});
export type YieldPoint = z.infer<typeof pointSchema>;
const chartSchema = z.object({ data: z.array(pointSchema) });

/** A pool's figures on one day: TVL in US dollars and yield per year in percent. */
export interface PoolYield {
  readonly pool: string;
  /** When DeFiLlama recorded the figures (ISO 8601). */
  readonly date: string;
  readonly tvlUsd: number;
  readonly apyPct: number;
  /** The part paid in trading fees or interest. */
  readonly feesPct: number;
  /** The part paid in reward tokens. */
  readonly rewardsPct: number;
}

/** The pool's daily figures, oldest first. */
export async function fetchChart(pool: string): Promise<YieldPoint[]> {
  const url = `${LLAMA}/chart/${encodeURIComponent(pool)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`DeFiLlama answered ${response.status} for pool ${pool}`);
  const parsed = chartSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error(`DeFiLlama's history for pool ${pool} is not in the expected shape`);
  return [...parsed.data.data].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

/** The last figures recorded at or before `seconds` (Unix time), or null if there were none yet. */
export function pointAt(points: readonly YieldPoint[], seconds: number): YieldPoint | null {
  let found: YieldPoint | null = null;
  for (const point of points) {
    const at = Date.parse(point.timestamp) / 1000;
    if (Number.isNaN(at) || at > seconds) continue;
    if (found === null || at >= Date.parse(found.timestamp) / 1000) found = point;
  }
  return found;
}

/** Figures recorded more than this long before a moment are not that day's: DeFiLlama's history has gaps. */
export const MAX_AGE_DAYS = 3;

/** The last figures recorded at or before `seconds`, if they are at most MAX_AGE_DAYS old then. */
export function freshPointAt(points: readonly YieldPoint[], seconds: number): YieldPoint | null {
  const point = pointAt(points, seconds);
  return point === null || seconds - Date.parse(point.timestamp) / 1000 > MAX_AGE_DAYS * 86_400 ? null : point;
}

/** A point as the desk reads it. Missing parts count as zero; a missing total is the sum of its parts. */
export function yieldOf(pool: string, point: YieldPoint): PoolYield {
  const feesPct = point.apyBase ?? 0;
  const rewardsPct = point.apyReward ?? 0;
  return { pool, date: point.timestamp, tvlUsd: point.tvlUsd ?? 0, apyPct: point.apy ?? feesPct + rewardsPct, feesPct, rewardsPct };
}

/** The yield a placement counts: everything, or only fees and interest. */
export function countedPct(figures: PoolYield, feesOnly: boolean): number {
  return feesOnly ? figures.feesPct : figures.apyPct;
}

/** Each listed pool's figures at `seconds`, leaving out pools DeFiLlama had no fresh figures for then. */
export async function poolYieldsAt(pools: readonly YieldPool[], seconds: number, chart: (pool: string) => Promise<YieldPoint[]>): Promise<PoolYield[]> {
  const read = await Promise.all(pools.map(async (listing) => ({ listing, point: freshPointAt(await chart(listing.pool), seconds) })));
  return read.flatMap(({ listing, point }) => (point === null ? [] : [yieldOf(listing.pool, point)]));
}

const listingSchema = z.object({
  chain: z.string(),
  pool: z.string(),
  project: z.string(),
  symbol: z.string(),
  exposure: z.string().nullable().optional(),
  underlyingTokens: z.array(z.string()).nullable().optional(),
});

/** A Hedera token ID from DeFiLlama's form of it: 0.0.x as it is, or a long-zero EVM address. */
export function hederaTokenId(text: string): string | null {
  if (/^0\.0\.\d+$/.test(text)) return text;
  const evm = /^0x0{24}([0-9a-fA-F]{16})$/.exec(text);
  return evm === null || evm[1] === undefined ? null : `0.0.${BigInt(`0x${evm[1]}`).toString()}`;
}

/** The pools DeFiLlama tracks on Hedera, with their tokens as Hedera IDs. Pools whose tokens it cannot name are left out. */
export async function listHederaPools(): Promise<{ pools: YieldPool[]; skipped: string[] }> {
  const response = await fetch(`${LLAMA}/pools`, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`DeFiLlama answered ${response.status} for its pool list`);
  const body = z.object({ data: z.array(z.unknown()) }).parse(await response.json());
  const pools: YieldPool[] = [];
  const skipped: string[] = [];
  for (const raw of body.data) {
    const entry = listingSchema.safeParse(raw);
    if (!entry.success || entry.data.chain !== "Hedera") continue;
    const tokens = (entry.data.underlyingTokens ?? []).map(hederaTokenId);
    const named = tokens.filter((token): token is string => token !== null);
    if (named.length === 0 || named.length !== tokens.length || named.length > 4) {
      skipped.push(entry.data.pool);
      continue;
    }
    const exposure = entry.data.exposure === "single" || (entry.data.exposure == null && named.length === 1) ? "single" : "multi";
    pools.push({ pool: entry.data.pool, project: entry.data.project.slice(0, 40), symbol: entry.data.symbol.slice(0, 40), tokens: named, exposure });
  }
  return { pools: pools.sort((a, b) => a.pool.localeCompare(b.pool)), skipped };
}

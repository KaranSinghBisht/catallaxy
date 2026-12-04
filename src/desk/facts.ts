import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { z } from "zod";
import type { Network } from "../chain/client";
import { longZeroAddress, readContract, type Hex } from "../chain/evm";
import { ContractRevert, mirrorGet } from "../chain/mirror";
import { DEX, V2_FEES } from "./dex";
import type { Snapshot, Venue, YieldPool } from "./types";
import { amountOutOf, buyCallData } from "./v2-call";
import { blockAt, secondsOf } from "./when";
import { readFeed, type FeedReading } from "./feeds";
import { fetchChart, poolYieldsAt, type PoolYield, type YieldPoint } from "./yields";

/**
 * The facts the desk's tools and the checker read, from the mirror node and by free contract
 * calls. With a snapshot, everything is read as of that moment, so a held-out job sees the same
 * world every time it is played.
 */

const key = z.object({ _type: z.string(), key: z.string() }).nullable();
const fraction = z.object({ numerator: z.number(), denominator: z.number() });
export const tokenFactsSchema = z.object({
  token_id: z.string(),
  name: z.string(),
  symbol: z.string(),
  decimals: z.coerce.number(),
  total_supply: z.string(),
  type: z.string(),
  treasury_account_id: z.string(),
  freeze_default: z.boolean(),
  pause_status: z.string(),
  admin_key: key,
  freeze_key: key,
  wipe_key: key,
  pause_key: key,
  kyc_key: key,
  supply_key: key,
  fee_schedule_key: key,
  custom_fees: z.object({
    fixed_fees: z.array(z.object({ amount: z.number(), denominating_token_id: z.string().nullable(), collector_account_id: z.string() })).default([]),
    fractional_fees: z.array(z.object({ amount: fraction, collector_account_id: z.string(), net_of_transfers: z.boolean().optional() })).default([]),
  }),
});
export type TokenFacts = z.infer<typeof tokenFactsSchema>;

export interface Holder {
  readonly account: string;
  readonly balance: string;
  /** Percent of total supply, to two decimals. */
  readonly pct: number;
}

export interface PoolFacts {
  /** The pool's account ID, or null if the token has no V1 pool against HBAR. */
  readonly pool: string | null;
  readonly hbarTinybars: string;
  readonly tokenUnits: string;
}

export interface FactSource {
  token(tokenId: string): Promise<TokenFacts | null>;
  /** Accounts holding at least 1% of supply, largest first (at most 100 by construction). */
  holders(tokenId: string): Promise<Holder[]>;
  pool(tokenId: string): Promise<PoolFacts>;
  /** Tokens out (smallest units) for `tinybars` of HBAR in, or null if the venue has no pool. */
  quote(venue: Venue, tokenId: string, tinybars: bigint): Promise<bigint | null>;
  /** The V1 pool as it was in the last block that started at or before `seconds` (Unix time). */
  poolAt(tokenId: string, seconds: number): Promise<PastPool>;
  /** Each listed pool's yield figures as of the snapshot (or now), leaving out pools with none then. */
  poolYields(pools: readonly YieldPool[]): Promise<PoolYield[]>;
  /** A Chainlink feed on the job's network as of the snapshot (or now), or null if there is none (src/desk/feeds.ts). */
  feed(pair: string): Promise<FeedReading | null>;
  /** The job's moment in Unix seconds: the snapshot's, or the first time a live job asks. */
  moment(): Promise<number>;
}

/** Pool histories, shared by every job of a process: each pool is fetched once in ten minutes. */
const CHART_TTL_MS = 10 * 60_000;
const charts = new Map<string, { readonly at: number; readonly points: Promise<YieldPoint[]> }>();
function chartOf(pool: string): Promise<YieldPoint[]> {
  const hit = charts.get(pool);
  if (hit !== undefined && Date.now() - hit.at < CHART_TTL_MS) return hit.points;
  const points = fetchChart(pool);
  charts.set(pool, { at: Date.now(), points });
  points.catch(() => charts.delete(pool));
  return points;
}

export interface PastPool {
  readonly at: Snapshot;
  readonly pool: PoolFacts;
}

const factoryAbi = parseAbi(["function getPair(address a, address b) view returns (address)"]);
const pairAbi = parseAbi(["function getReserves() view returns (uint112 r0, uint112 r1, uint32 t)", "function token0() view returns (address)"]);
const routerAbi = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]);
/** A deadline no simulated swap can miss (the year 2100), in Unix seconds. */
const NO_DEADLINE = 4_102_444_800;
const ZERO = "0x0000000000000000000000000000000000000000";
const balancesSchema = z.object({ balances: z.array(z.object({ account: z.string(), balance: z.number() })) });
const contractSchema = z.object({ contract_id: z.string() });

export class LiveFacts implements FactSource {
  private readonly cache = new Map<string, Promise<unknown>>();

  constructor(
    private readonly network: Network,
    private readonly snapshot: Snapshot | null,
  ) {}

  private once<T>(name: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(name);
    if (hit !== undefined) return hit as Promise<T>;
    const loading = load();
    this.cache.set(name, loading);
    loading.catch(() => this.cache.delete(name));
    return loading;
  }

  private read(to: Hex, data: Hex): Promise<Hex> {
    return readContract(this.network, { to, data, ...(this.snapshot === null ? {} : { block: this.snapshot.block }) });
  }

  private get asOf(): string {
    return this.snapshot === null ? "" : `timestamp=lte:${this.snapshot.timestamp}`;
  }

  token(tokenId: string): Promise<TokenFacts | null> {
    return this.once(`token:${tokenId}`, async () => {
      const body = await mirrorGet(this.network, `/api/v1/tokens/${tokenId}${this.asOf === "" ? "" : `?${this.asOf}`}`);
      return body === null ? null : tokenFactsSchema.parse(body);
    });
  }

  holders(tokenId: string): Promise<Holder[]> {
    return this.once(`holders:${tokenId}`, async () => {
      const token = await this.token(tokenId);
      if (token === null) return [];
      const supply = BigInt(token.total_supply);
      if (supply === 0n) return [];
      const onePercent = supply / 100n > 0n ? supply / 100n : 1n;
      const query = [`account.balance=gte:${onePercent}`, "limit=100", this.asOf].filter((part) => part !== "").join("&");
      const body = await mirrorGet(this.network, `/api/v1/tokens/${tokenId}/balances?${query}`);
      const rows = body === null ? [] : balancesSchema.parse(body).balances;
      return rows
        .sort((a, b) => b.balance - a.balance)
        .map((row) => ({
          account: row.account,
          balance: String(row.balance),
          pct: Number((BigInt(row.balance) * 10_000n) / supply) / 100,
        }));
    });
  }

  poolYields(pools: readonly YieldPool[]): Promise<PoolYield[]> {
    const seconds = (this.snapshot === null ? null : secondsOf(this.snapshot.timestamp)) ?? Date.now() / 1000;
    return poolYieldsAt(pools, seconds, chartOf);
  }

  feed(pair: string): Promise<FeedReading | null> {
    return this.once(`feed:${pair}`, () => readFeed(this.network, pair, this.snapshot === null ? null : this.snapshot.block));
  }

  moment(): Promise<number> {
    return this.once("moment", async () => Math.floor((this.snapshot === null ? null : secondsOf(this.snapshot.timestamp)) ?? Date.now() / 1000));
  }

  poolAt(tokenId: string, seconds: number): Promise<PastPool> {
    return this.once(`poolAt:${tokenId}:${seconds}`, async () => {
      const at = await blockAt(this.network, seconds);
      return { at, pool: await new LiveFacts(this.network, at).pool(tokenId) };
    });
  }

  pool(tokenId: string): Promise<PoolFacts> {
    return this.once(`pool:${tokenId}`, async () => {
      const dex = DEX[this.network];
      const whbar = longZeroAddress(dex.whbar);
      const token = longZeroAddress(tokenId);
      const pairRaw = await this.read(longZeroAddress(dex.v1Factory), encodeFunctionData({ abi: factoryAbi, functionName: "getPair", args: [whbar, token] }));
      const pair = decodeFunctionResult({ abi: factoryAbi, functionName: "getPair", data: pairRaw });
      if (pair.toLowerCase() === ZERO) return { pool: null, hbarTinybars: "0", tokenUnits: "0" };
      const [r0, r1] = decodeFunctionResult({ abi: pairAbi, functionName: "getReserves", data: await this.read(pair, encodeFunctionData({ abi: pairAbi, functionName: "getReserves" })) });
      const token0 = decodeFunctionResult({ abi: pairAbi, functionName: "token0", data: await this.read(pair, encodeFunctionData({ abi: pairAbi, functionName: "token0" })) });
      const hbarFirst = token0.toLowerCase() === whbar.toLowerCase();
      const contract = contractSchema.safeParse(await mirrorGet(this.network, `/api/v1/contracts/${pair}`));
      return {
        pool: contract.success ? contract.data.contract_id : pair,
        hbarTinybars: String(hbarFirst ? r0 : r1),
        tokenUnits: String(hbarFirst ? r1 : r0),
      };
    });
  }

  /** At a snapshot a quote never changes, so it is read once. Live quotes are read fresh every time. */
  quote(venue: Venue, tokenId: string, tinybars: bigint): Promise<bigint | null> {
    const read = (): Promise<bigint | null> =>
      venue === "v1" ? this.quoteV1(tokenId, tinybars) : this.quoteV2(tokenId, tinybars);
    return this.snapshot === null ? read() : this.once(`quote:${venue}:${tokenId}:${tinybars}`, read);
  }

  private async quoteV1(tokenId: string, tinybars: bigint): Promise<bigint | null> {
    const dex = DEX[this.network];
    const path = [longZeroAddress(dex.whbar), longZeroAddress(tokenId)];
    try {
      const raw = await this.read(longZeroAddress(dex.v1Router), encodeFunctionData({ abi: routerAbi, functionName: "getAmountsOut", args: [tinybars, path] }));
      return decodeFunctionResult({ abi: routerAbi, functionName: "getAmountsOut", data: raw }).at(-1) ?? null;
    } catch (error) {
      if (error instanceof ContractRevert) return null; // the router reverts when there is no pool or no liquidity
      throw error;
    }
  }

  private async quoteV2(tokenId: string, tinybars: bigint): Promise<bigint | null> {
    const best = await this.bestV2(tokenId, tinybars);
    return best === null ? null : best.out;
  }

  /**
   * The best V2 quote over the fee tiers, and the tier that gives it. A quote is the swap itself,
   * simulated on the mirror node: nothing is sent. (V2's own quoter cannot be used on mainnet: the
   * public mirror node and relay refuse calls to it. On testnet the two agree to the unit.) The
   * wrapped-HBAR contract stands in as the payer, because it always holds HBAR, and the token's
   * treasury as the receiver, because it can always hold the token.
   */
  async bestV2(tokenId: string, tinybars: bigint): Promise<{ out: bigint; fee: number } | null> {
    const token = await this.token(tokenId);
    if (token === null) return null;
    const dex = DEX[this.network];
    let best: { out: bigint; fee: number } | null = null;
    for (const fee of V2_FEES) {
      const request = { network: this.network, tokenId, fee, amountIn: tinybars, minOut: 0n, trader: longZeroAddress(token.treasury_account_id), deadline: NO_DEADLINE };
      try {
        const returned = await readContract(this.network, {
          to: longZeroAddress(dex.v2Router),
          data: buyCallData(request),
          from: longZeroAddress(dex.whbarContract),
          value: Number(tinybars),
          ...(this.snapshot === null ? {} : { block: this.snapshot.block }),
        });
        const out = amountOutOf(returned);
        if (best === null || out > best.out) best = { out, fee };
      } catch (error) {
        if (error instanceof ContractRevert) continue; // no pool at this fee tier
        throw error;
      }
    }
    return best;
  }
}

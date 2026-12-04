import { decodeFunctionResult, encodeFunctionData, encodePacked, parseAbi } from "viem";
import { z } from "zod";
import type { Network } from "../chain/client";
import { longZeroAddress, readContract, type Hex } from "../chain/evm";
import { mirrorGet } from "../chain/mirror";
import type { Snapshot, Venue } from "./types";

/**
 * The facts the desk's tools and the checker read, from the mirror node and by free contract
 * calls. With a snapshot, everything is read as of that moment, so a held-out job sees the same
 * world every time it is played.
 */

export const DEX: Record<Network, { v1Factory: string; v1Router: string; v2Quoter: string; v2Router: string; whbar: string }> = {
  testnet: { v1Factory: "0.0.9959", v1Router: "0.0.19264", v2Quoter: "0.0.1390002", v2Router: "0.0.1414040", whbar: "0.0.15058" },
  mainnet: { v1Factory: "0.0.1062784", v1Router: "0.0.3045981", v2Quoter: "0.0.3949424", v2Router: "0.0.3949434", whbar: "0.0.1456986" },
};
/** SaucerSwap V2's fee tiers, in hundredths of a basis point. */
export const V2_FEES = [500, 1500, 3000, 10000] as const;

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
}

const factoryAbi = parseAbi(["function getPair(address a, address b) view returns (address)"]);
const pairAbi = parseAbi(["function getReserves() view returns (uint112 r0, uint112 r1, uint32 t)", "function token0() view returns (address)"]);
const routerAbi = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]);
const quoterAbi = parseAbi(["function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] a, uint32[] b, uint256 gasEstimate)"]);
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
    } catch {
      return null; // the router reverts when there is no pool or no liquidity
    }
  }

  /** The best quote over V2's fee tiers; a tier with no pool reverts and is skipped. */
  private async quoteV2(tokenId: string, tinybars: bigint): Promise<bigint | null> {
    const best = await this.bestV2(tokenId, tinybars);
    return best === null ? null : best.out;
  }

  async bestV2(tokenId: string, tinybars: bigint): Promise<{ out: bigint; fee: number } | null> {
    const dex = DEX[this.network];
    let best: { out: bigint; fee: number } | null = null;
    for (const fee of V2_FEES) {
      const path = encodePacked(["address", "uint24", "address"], [longZeroAddress(dex.whbar), fee, longZeroAddress(tokenId)]);
      try {
        const raw = await this.read(longZeroAddress(dex.v2Quoter), encodeFunctionData({ abi: quoterAbi, functionName: "quoteExactInput", args: [path, tinybars] }));
        const out = decodeFunctionResult({ abi: quoterAbi, functionName: "quoteExactInput", data: raw })[0];
        if (best === null || out > best.out) best = { out, fee };
      } catch {
        continue; // no pool at this fee tier
      }
    }
    return best;
  }
}

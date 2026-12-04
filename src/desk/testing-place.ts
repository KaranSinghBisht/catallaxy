import type { TokenFacts } from "./facts";
import { sauceFacts, type FakeToken } from "./testing";
import type { DeskJob, PlaceRule, YieldPool } from "./types";
import type { PoolYield } from "./yields";

/**
 * Test helpers for family C: four pools DeFiLlama tracked on Hedera, with the figures it recorded for
 * Dec 3, 2026, and their tokens' freeze keys as the mainnet mirror node showed them (USDC can be frozen).
 */

export const WHBAR = "0.0.1456986";
export const SAUCE_MAINNET = "0.0.731861";
export const USDC = "0.0.456858";
export const DOVU = "0.0.3716059";

const listing = (pool: string, project: string, symbol: string, tokens: string[], exposure: "single" | "multi"): YieldPool => ({ pool, project, symbol, tokens, exposure });
export const POOLS = {
  sauceHbar: listing("d88fe316-2ed0-4dd1-b205-739be5aa5814", "saucerswap-v1", "SAUCE-HBAR", [SAUCE_MAINNET, WHBAR], "multi"),
  usdcHbar: listing("fd41363a-f064-4e74-b710-ee2b3658c32b", "saucerswap-v1", "USDC-HBAR", [USDC, WHBAR], "multi"),
  hbarDovu: listing("25280848-1b55-488e-b9af-925c8330e8de", "saucerswap-v1", "HBAR-DOVU", [WHBAR, DOVU], "multi"),
  isleUsdc: listing("69f3d1b3-aa9f-4ef9-9b4d-e8ce652c4430", "isle-finance", "USDC", [USDC], "single"),
} as const;

const figures = (pool: YieldPool, tvlUsd: number, feesPct: number, rewardsPct: number): PoolYield => ({
  pool: pool.pool,
  date: "2026-12-03T23:01:36.872Z",
  tvlUsd,
  apyPct: feesPct + rewardsPct,
  feesPct,
  rewardsPct,
});
export const YIELDS: Readonly<Record<string, PoolYield>> = Object.fromEntries(
  [
    figures(POOLS.sauceHbar, 485_336, 0.43, 5.67),
    figures(POOLS.usdcHbar, 370_099, 4.47, 2.26),
    figures(POOLS.hbarDovu, 51_444, 8.44, 6.79),
    figures(POOLS.isleUsdc, 533_290, 32.37, 0),
  ].map((row) => [row.pool, row]),
);

const token = (id: string, symbol: string, freezable: boolean): FakeToken => {
  const facts: TokenFacts = { ...sauceFacts, token_id: id, symbol, name: symbol, freeze_key: freezable ? { _type: "ProtobufEncoded", key: "0a0518cda7e003" } : null };
  return { facts, holders: [], pool: { pool: null, hbarTinybars: "0", tokenUnits: "0" }, perHbar: { v1: null, v2: null } };
};
export const PLACE_TOKENS: Readonly<Record<string, FakeToken>> = {
  [WHBAR]: token(WHBAR, "WHBAR", false),
  [SAUCE_MAINNET]: token(SAUCE_MAINNET, "SAUCE", false),
  [USDC]: token(USDC, "USDC", true),
  [DOVU]: token(DOVU, "DOVU", false),
};

export const OPEN_PLACE_RULE: PlaceRule = { minTvlUsd: null, noFreeze: false, feesOnly: false, singleOnly: false, maxPoolPct: null, minCashPct: null };

/** 200 HBAR to place among the four pools, recorded on mainnet at the scout's block. */
export function placeJob(rule: Partial<PlaceRule> = {}): DeskJob {
  return {
    id: "job-c",
    family: "C",
    brief: "Put 200 HBAR to work for a month among the pools listed. Nothing the issuer can freeze. No more than half in any one pool.",
    token: WHBAR,
    tradeHbar: 1,
    network: "mainnet",
    snapshot: { block: 103_100_009, timestamp: "1796349078.888876358" },
    cashHbar: 200,
    pools: Object.values(POOLS),
    rule: { ...OPEN_PLACE_RULE, ...rule },
  };
}

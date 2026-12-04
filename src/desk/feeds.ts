import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import type { Network } from "../chain/client";
import { readContract, type Hex } from "../chain/evm";
import { ContractRevert } from "../chain/mirror";
import type { FactSource } from "./facts";

/**
 * Chainlink's price feeds on Hedera, and the check a desk makes before trusting a pool's price: does
 * the pool price the token as the oracle does, and is the oracle fresh? Bonzo Lend on Hedera is
 * reported to have lost about $9M in July 2026 to a manipulated price its oracle took on trust.
 *
 * Addresses from Chainlink's own lists (reference-data-directory.vercel.app, feeds-hedera-mainnet.json
 * and feeds-hedera-testnet.json, read Sat Dec 5, 2026). Every feed has a 24-hour heartbeat: it updates
 * at least daily, and sooner when its price moves past a threshold (0.5% for HBAR/USD).
 */
export const FEEDS: Readonly<Record<Network, Readonly<Record<string, Hex>>>> = {
  mainnet: {
    "HBAR/USD": "0xAF685FB45C12b92b5054ccb9313e135525F9b5d5",
    "HBARX/HBAR": "0xA40687d48DdE2Be4B7c06FF2564E85D06de343b8",
    "USDC/USD": "0x2b358642c7C37b6e400911e4FE41770424a7349F",
    "USDT/USD": "0x8F4978D9e5eA44bF915611b73f45003c61f1BC79",
    "DAI/USD": "0x64d5B38ae9f06b77F9A49Dd4d0a7f8dbd6d52e05",
    "USD1/USD": "0xB11291eFeAfaA945B2809Dd3745f721C5f3c1F57",
    "BTC/USD": "0xaD01E27668658Cc8c1Ce6Ed31503D75F31eEf480",
    "WBTC/USD": "0x99Ce0189331e81a2e255eF4DD35D393e16CE46d7",
    "ETH/USD": "0xd2D2CB0AEb29472C3008E291355757AD6225019e",
    "LINK/USD": "0xB006e5ED0B9CfF64BAD53b47582FcE3c885EA4b2",
    "AVAX/USD": "0x5bB7AE4F624E68d5723558AA6671104d40C58954",
    "DOGE/USD": "0x6c027c13B9ea298C6706c13376f94CbBD77aa555",
    "SHIB/USD": "0x689dA15a5Eb9c3e8341301C997aE2A5b02bc0153",
    "SOL/USD": "0x57122b667F8DeE27DD008a9c771C466bE617bE3D",
    "XRP/USD": "0x4691839F3B1625eb15700B9B35ca83Dc72BbD79F",
    "DOT/USD": "0x869a8D083cD9cA6ED8689B3b997b2E439E2F72E1",
    "UNI/USD": "0xf529666666dfD18738EE20d0F456bb5c859CB165",
    "ADA/USD": "0x4809beEE1d503809EDa3c3aFDC39A7392af2C36A",
    "BNB/USD": "0x4663a11fF058dFB0A58510A6D7941946711148Fa",
    "POL/USD": "0x949F2E172E868249614B6F3165F2B430B3fb49c7",
  },
  testnet: {
    "HBAR/USD": "0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a",
    "USDC/USD": "0xb632a7e7e02d76c0Ce99d9C62c7a2d1B5F92B6B5",
    "USDT/USD": "0x06823de8E77d708C4cB72Cbf04495D67afF4Bd37",
    "DAI/USD": "0xdA2aBF7C90aDC73CDF5cA8d720B87bD5F5863389",
    "BTC/USD": "0x058fE79CB5775d4b167920Ca6036B824805A9ABd",
    "ETH/USD": "0xb9d461e0b962aF219866aDfA7DD19C52bB9871b9",
    "LINK/USD": "0xF111b70231E89D69eBC9f6C9208e9890383Ef432",
  },
};

/**
 * The feed a token claims, from its symbol: LINK[hts] → LINK/USD, WETH[hts] → ETH/USD, HBARX →
 * HBARX/HBAR (Stader's exchange rate). A token is taken at its word: one that calls itself USDC is
 * checked against USDC's price, which is how an impostor shows. HBAR is the unit, so WHBAR has none.
 */
export function feedPairFor(network: Network, symbol: string): string | null {
  const feeds = FEEDS[network];
  const base = symbol.toUpperCase().replace(/\[HTS\]$/, "").trim();
  if (base === "HBARX") return "HBARX/HBAR" in feeds ? "HBARX/HBAR" : null;
  const names = [base, ...(base.startsWith("W") ? [base.slice(1)] : [])].filter((name) => name !== "HBAR");
  const found = names.find((name) => `${name}/USD` in feeds);
  return found === undefined ? null : `${found}/USD`;
}

const abi = parseAbi([
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

export interface FeedReading {
  readonly pair: string;
  /** The feed's answer in its own units: the price is answer ÷ 10^decimals. */
  readonly answer: string;
  readonly decimals: number;
  /** Unix seconds of the feed's last update, as of the block read. */
  readonly updatedAt: number;
}

/** A feed as of `block` (the latest if null), or null if there is no such feed on the network or it did not exist then. */
export async function readFeed(network: Network, pair: string, block: number | null): Promise<FeedReading | null> {
  const address = FEEDS[network][pair];
  if (address === undefined) return null;
  const at = block === null ? {} : { block };
  try {
    const decimals = decodeFunctionResult({ abi, functionName: "decimals", data: await readContract(network, { to: address, data: encodeFunctionData({ abi, functionName: "decimals" }), ...at }) });
    const round = decodeFunctionResult({ abi, functionName: "latestRoundData", data: await readContract(network, { to: address, data: encodeFunctionData({ abi, functionName: "latestRoundData" }), ...at }) });
    return { pair, answer: round[1].toString(), decimals: Number(decimals), updatedAt: Number(round[3]) };
  } catch (error) {
    // A feed deployed after the block reverts without a reason.
    if (error instanceof ContractRevert) return null;
    throw error;
  }
}

const priceOf = (reading: FeedReading): number => Number(reading.answer) / 10 ** reading.decimals;

export interface FeedCheck {
  readonly pair: string;
  /** The token's feed, then HBAR/USD when the pair is priced in USD. */
  readonly readings: readonly FeedReading[];
  /** HBAR per whole token by the oracle. */
  readonly oracleHbar: number;
  /** HBAR per whole token by the V1 pool's reserves, or null without a V1 pool. */
  readonly poolHbar: number | null;
  /** (pool − oracle) ÷ oracle in basis points, rounded: positive when the pool asks more than the oracle. Null without a pool. */
  readonly gapBp: number | null;
  /** Seconds since the older feed's last update, at the job's moment. */
  readonly ageSeconds: number;
}

/** The oracle against the pool for a token, at the job's moment; null if no feed covers the token there. */
export async function feedCheck(facts: FactSource, network: Network, tokenId: string): Promise<FeedCheck | null> {
  const token = await facts.token(tokenId);
  const pair = token === null ? null : feedPairFor(network, token.symbol);
  if (token === null || pair === null) return null;
  const own = await facts.feed(pair);
  const hbarUsd = pair.endsWith("/USD") ? await facts.feed("HBAR/USD") : null;
  if (own === null || (pair.endsWith("/USD") && hbarUsd === null)) return null;
  const readings = hbarUsd === null ? [own] : [own, hbarUsd];
  const oracleHbar = hbarUsd === null ? priceOf(own) : priceOf(own) / priceOf(hbarUsd);
  const pool = await facts.pool(tokenId);
  const units = BigInt(pool.tokenUnits);
  const poolHbar = pool.pool === null || units === 0n ? null : Number(pool.hbarTinybars) / 1e8 / (Number(units) / 10 ** Number(token.decimals));
  const gapBp = poolHbar === null ? null : Math.round(((poolHbar - oracleHbar) / oracleHbar) * 10_000);
  const moment = await facts.moment();
  return { pair, readings, oracleHbar, poolHbar, gapBp, ageSeconds: Math.max(0, moment - Math.min(...readings.map((reading) => reading.updatedAt))) };
}

import { z } from "zod";
import type { PoolFacts } from "../facts";
import { poolChange, reservesOf } from "../review";
import { tokenId } from "../types";
import { isoSecond, secondsOf } from "../when";
import { answer, defineTool, refuse } from "./tool";

/** How far back the tool reads. The drafted jobs stay well inside it. */
const MAX_DAYS = 60;

const poolView = (pool: PoolFacts) => (pool.pool === null ? null : { account: pool.pool, hbar_tinybars: pool.hbarTinybars, token_units: pool.tokenUnits });

export const history = defineTool({
  role: "history",
  description:
    "Price history on SaucerSwap V1. Reads a token's V1 pool as it was at a past moment and as it is now. Returns both " +
    "pools' reserves (HBAR in tinybars, the token in its smallest units), the token's decimals, how far its price in " +
    "HBAR has fallen since then in percent (negative if it rose), and how much of its HBAR the pool has lost in percent " +
    `(negative if it grew). A pool is null when there was none. At most ${MAX_DAYS} days back.`,
  input: z.object({
    token: tokenId,
    since: z.string().max(40).describe("The past moment: an ISO 8601 time with a time zone, for example 2026-11-20T14:05:00Z"),
  }),
  async run(input, { facts, job }) {
    const since = secondsOf(input.since);
    if (since === null) return refuse("since must be an ISO 8601 time with a time zone, for example 2026-11-20T14:05:00Z");
    const now = (job.snapshot === null ? null : secondsOf(job.snapshot.timestamp)) ?? Date.now() / 1000;
    if (since >= now) return refuse(`since must be before now, which is ${isoSecond(now)}`);
    if (now - since > MAX_DAYS * 86_400) return refuse(`since may be at most ${MAX_DAYS} days before now, which is ${isoSecond(now)}`);
    const [past, current, token] = await Promise.all([facts.poolAt(input.token, since), facts.pool(input.token), facts.token(input.token)]);
    const then = reservesOf(past.pool);
    const latest = reservesOf(current);
    const change = then === null || latest === null ? null : poolChange(then, latest);
    return answer({
      token: input.token,
      decimals: token?.decimals ?? null,
      then: { block: past.at.block, timestamp: past.at.timestamp, pool: poolView(past.pool) },
      now: { pool: poolView(current) },
      price_drop_pct: change?.priceDropPct ?? null,
      hbar_drain_pct: change?.hbarDrainPct ?? null,
    });
  },
});

import { z } from "zod";
import type { PoolYield } from "../yields";
import { answer, defineTool, refuse } from "./tool";

const SORTS = {
  apy: (row: PoolYield) => row.apyPct,
  fees: (row: PoolYield) => row.feesPct,
  tvl: (row: PoolYield) => row.tvlUsd,
} as const;

export const yields = defineTool({
  role: "yields",
  description:
    "Yields on Hedera from DeFiLlama, for the pools this job lists, as they were on the job's date. For each pool: its " +
    "DeFiLlama ID, project, symbol, tokens (Hedera token IDs; WHBAR stands for HBAR), exposure (single, or multi: two " +
    "tokens, so impermanent loss), TVL in US dollars, and yield per year in percent, split into fees (trading fees or " +
    "interest) and rewards (paid in reward tokens). It does not show who can freeze a token.",
  input: z.object({ sort_by: z.enum(["apy", "fees", "tvl"]).describe("Highest first: total yield, fee yield, or TVL") }),
  async run(input, { job, facts }) {
    if (job.family !== "C") return refuse("this job lists no yield pools");
    const listings = new Map(job.pools.map((listing) => [listing.pool, listing]));
    const key = SORTS[input.sort_by];
    const rows = (await facts.poolYields(job.pools)).sort((a, b) => key(b) - key(a) || a.pool.localeCompare(b.pool));
    return answer({
      pools: rows.flatMap((row) => {
        const listing = listings.get(row.pool);
        if (listing === undefined) return [];
        const { pool, project, symbol, tokens, exposure } = listing;
        return [{ pool, project, symbol, tokens, exposure, tvl_usd: row.tvlUsd, apy_pct: row.apyPct, fees_pct: row.feesPct, rewards_pct: row.rewardsPct, recorded: row.date }];
      }),
    });
  },
});

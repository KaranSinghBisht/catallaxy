import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { historyKey, type HistoryBook, type ReviewSource } from "../desk/draft-review";
import type { TokenProfile } from "../desk/scout";
import { snapshotSchema } from "../desk/types";

/** A scout's output file (`npm run scout`): its network, its block and the tokens it profiled. */
/**
 * The scouts the drafter reads by default. The last is one token read later: Circle's testnet USDC,
 * whose V1 pool Chainlink's feed vouches for, so that a live job can pass an oracle condition.
 */
export const DEFAULT_SCOUTS = "jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json,jobs/scout-testnet-oracle.json";

export const scoutSchema = z.object({
  network: z.enum(["testnet", "mainnet"]),
  snapshot: snapshotSchema,
  profiles: z.array(z.custom<TokenProfile>((value) => typeof value === "object" && value !== null && "token" in value)),
});
export type ScoutData = z.infer<typeof scoutSchema>;

export function readScout(path: string): ScoutData {
  const parsed = scoutSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`${path} is not a scout file`);
  return parsed.data;
}

/** Where the pool history for a scout file lives: jobs/scout-mainnet.json → jobs/history-mainnet.json. */
export function historyPathFor(scoutPath: string): string {
  if (!/scout-[^/]+\.json$/.test(scoutPath)) throw new Error(`${scoutPath} is not named scout-<name>.json`);
  return scoutPath.replace(/scout-([^/]+\.json)$/, "history-$1");
}

const digits = z.string().regex(/^\d+$/);
const poolSchema = z.object({ pool: z.string().nullable(), hbarTinybars: digits, tokenUnits: digits });

/** A pool-history file (`npm run scout:history`): the scout's block, the earlier moments, and each token's pools. */
export const historySchema = z.object({
  network: z.enum(["testnet", "mainnet"]),
  snapshot: snapshotSchema,
  times: z.array(z.object({ since: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/), at: snapshotSchema })),
  pools: z.record(z.string(), z.object({ now: poolSchema, past: z.array(poolSchema) })),
});

/** The pool histories that sit next to the given scout files. A scout without one adds nothing. */
export function readHistories(scoutPaths: readonly string[]): HistoryBook {
  const book = new Map<string, ReviewSource>();
  for (const scoutPath of scoutPaths) {
    const path = historyPathFor(scoutPath);
    if (!existsSync(path)) continue;
    const parsed = historySchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!parsed.success) throw new Error(`${path} is not a pool-history file`);
    const { network, snapshot, times, pools } = parsed.data;
    for (const [token, history] of Object.entries(pools)) {
      if (history.past.length !== times.length) throw new Error(`${path}: ${token} has ${history.past.length} past pools for ${times.length} moments`);
      book.set(historyKey(network, token, snapshot.block), { times, pools: history });
    }
  }
  return book;
}

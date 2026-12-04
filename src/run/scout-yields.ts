import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { LiveFacts } from "../desk/facts";
import type { Candidate } from "../desk/place";
import type { Snapshot, YieldPool } from "../desk/types";
import { secondsOf } from "../desk/when";
import { fetchChart, freshPointAt, listHederaPools, yieldOf, type YieldPoint } from "../desk/yields";
import { say } from "./report";
import { historySchema } from "./scout-file";
import { yieldsFileSchema } from "./yields-file";

/**
 * Reads the pools DeFiLlama tracks on Hedera at the mainnet scout's block and at the earlier moments of
 * its pool history: each pool's TVL and yield that day, and which of its tokens could be frozen then.
 * The drafter writes placements (family C) from the file offline. Read-only.
 *
 *   npm run scout:yields -- --history jobs/history-mainnet.json --out jobs/yields-mainnet.json
 */

async function frozenTokens(snapshot: Snapshot, pools: readonly YieldPool[]): Promise<Set<string>> {
  const facts = new LiveFacts("mainnet", snapshot);
  const tokens = [...new Set(pools.flatMap((pool) => pool.tokens))];
  const frozen = new Set<string>();
  for (const token of tokens) if (((await facts.token(token))?.freeze_key ?? null) !== null) frozen.add(token);
  return frozen;
}

async function momentOf(snapshot: Snapshot, pools: readonly YieldPool[], charts: ReadonlyMap<string, YieldPoint[]>): Promise<{ snapshot: Snapshot; candidates: Candidate[] }> {
  const seconds = secondsOf(snapshot.timestamp);
  if (seconds === null) throw new Error(`the snapshot time ${snapshot.timestamp} is not a time`);
  const frozen = await frozenTokens(snapshot, pools);
  const candidates = pools.flatMap((listing) => {
    const point = freshPointAt(charts.get(listing.pool) ?? [], seconds);
    return point === null ? [] : [{ listing, figures: yieldOf(listing.pool, point), frozen: listing.tokens.filter((token) => frozen.has(token)) }];
  });
  return { snapshot, candidates };
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { history: { type: "string", default: "jobs/history-mainnet.json" }, out: { type: "string", default: "jobs/yields-mainnet.json" } } });
  const history = historySchema.parse(JSON.parse(readFileSync(values.history, "utf8")));
  if (history.network !== "mainnet") throw new Error("placements are drafted from mainnet moments");
  const snapshots = [history.snapshot, ...history.times.map((time) => time.at)];
  const { pools, skipped } = await listHederaPools();
  const charts = new Map<string, YieldPoint[]>();
  for (const pool of pools) charts.set(pool.pool, await fetchChart(pool.pool));
  const moments = [];
  for (const snapshot of snapshots) moments.push(await momentOf(snapshot, pools, charts));
  const file = yieldsFileSchema.parse({ network: "mainnet", moments, skipped });
  writeFileSync(values.out, `${JSON.stringify(file, null, 2)}\n`);
  say(`${pools.length} Hedera pools on DeFiLlama (${skipped.length} skipped: tokens it does not name), at ${moments.length} moments: ${moments.map((moment) => `${moment.candidates.length} with figures`).join(", ")}. Written to ${values.out}.`);
}

main().catch((error: unknown) => {
  process.stderr.write(`scout yields failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

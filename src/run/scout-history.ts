import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { sellable } from "../desk/draft";
import { pastTimes, poolHistory, type PoolHistory } from "../desk/pool-history";
import { say } from "./report";
import { historyPathFor, readScout } from "./scout-file";

/**
 * For every token a scout found with a usable V1 pool, reads that pool at the scout's block and at
 * four earlier moments, and writes them next to the scout file, so the drafter can write position
 * reviews (family D) offline. Read-only.
 *
 *   npm run scout:history -- --scout jobs/scout-testnet.json,jobs/scout-mainnet.json
 */

async function scoutHistory(path: string): Promise<void> {
  const { network, snapshot, profiles } = readScout(path);
  const times = await pastTimes(network, snapshot);
  const tokens = profiles.filter(sellable).map((profile) => profile.token);
  const pools: Record<string, PoolHistory> = {};
  const failed: string[] = [];
  for (const token of tokens) {
    try {
      pools[token] = await poolHistory(network, snapshot, times, token);
    } catch (error) {
      failed.push(`${token}: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  const out = historyPathFor(path);
  writeFileSync(out, `${JSON.stringify({ network, snapshot, times, pools, failed }, null, 2)}\n`);
  say(`${path}: ${Object.keys(pools).length} pools at ${times.length + 1} moments (${times.map((time) => time.since).join(", ")}), ${failed.length} failed. Written to ${out}.`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { scout: { type: "string", default: "jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json" } },
  });
  for (const path of values.scout.split(",")) await scoutHistory(path);
}

main().catch((error: unknown) => {
  process.stderr.write(`scout history failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

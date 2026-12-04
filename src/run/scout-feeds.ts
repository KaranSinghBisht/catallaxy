import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { LiveFacts } from "../desk/facts";
import { feedCheck, feedPairFor } from "../desk/feeds";
import type { ScoutedFeed } from "../desk/scout";
import { feedKey, FEEDS_FILE } from "./feeds-file";
import { say } from "./report";
import { readScout } from "./scout-file";

/**
 * Reads Chainlink's price of every scouted token a feed covers, against its V1 pool, at its scout's
 * block, for the oracle conditions the drafter writes (src/desk/draft-vet.ts). Read-only.
 *
 *   npm run scout:feeds [-- --scout jobs/scout-testnet.json,… --out jobs/feeds-scouted.json]
 */

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      scout: { type: "string", default: "jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json" },
      out: { type: "string", default: FEEDS_FILE },
    },
  });
  const book: Record<string, ScoutedFeed> = {};
  say("| Network | Token | Symbol | Feed | Gap | Older feed's age |");
  say("|---|---|---|---|---|---|");
  for (const path of values.scout.split(",")) {
    const { network, snapshot, profiles } = readScout(path);
    for (const profile of profiles) {
      if (feedPairFor(network, profile.symbol) === null) continue;
      const check = await feedCheck(new LiveFacts(network, snapshot), network, profile.token);
      if (check === null) continue;
      book[feedKey(network, profile.token, snapshot.block)] = { pair: check.pair, gapBp: check.gapBp, ageSeconds: Math.round(check.ageSeconds) };
      const gap = check.gapBp === null ? "no V1 pool" : `${check.gapBp / 100}%`;
      say(`| ${network} | ${profile.token} | ${profile.symbol} | ${check.pair} | ${gap} | ${(check.ageSeconds / 3_600).toFixed(1)} h |`);
    }
  }
  writeFileSync(values.out, `${JSON.stringify(book, null, 2)}\n`);
  say(`\nWrote ${Object.keys(book).length} tokens to ${values.out}.`);
}

main().catch((error: unknown) => {
  process.stderr.write(`scout:feeds failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

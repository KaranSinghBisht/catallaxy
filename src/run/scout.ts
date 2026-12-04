import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import type { Network } from "../chain/client";
import { hbarPairedTokens, latestSnapshot, profileToken, type TokenProfile } from "../desk/scout";

/**
 * Lists real tokens with their facts, for writing job briefs.
 *
 *   npm run scout -- --network testnet --sample 150
 *   npm run scout -- --network mainnet --sample 80 --oldest
 *   npm run scout -- --network mainnet --tokens 0.0.731861,0.0.456858
 *
 * Read-only: it sends no transaction and needs no key. Writes jobs/scout-<network>.json.
 */

const write = (line: string): void => void process.stdout.write(`${line}\n`);

function row(profile: TokenProfile): string {
  const fee = profile.fixedFees > 0 ? `fixed×${profile.fixedFees}` : profile.maxFractionalFeeBp > 0 ? `${profile.maxFractionalFeeBp / 100}%` : "–";
  const cells = [profile.token, profile.symbol.slice(0, 14), profile.keys.join(" ") || "–", profile.adminKey ? "yes" : "no", fee, profile.poolHbar, profile.topHolderPct, profile.quoteV1 ?? "–", profile.quoteV2 ?? "–"];
  return `| ${cells.join(" | ")} |`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      network: { type: "string", default: "testnet" },
      sample: { type: "string", default: "120" },
      oldest: { type: "boolean", default: false },
      tokens: { type: "string" },
      probe: { type: "string", default: "2" },
      out: { type: "string" },
    },
  });
  if (values.network !== "testnet" && values.network !== "mainnet") throw new Error("--network is testnet or mainnet");
  const network: Network = values.network;
  const probeHbar = Number(values.probe);
  const snapshot = await latestSnapshot(network);
  const tokens = values.tokens === undefined ? await hbarPairedTokens(network, Number(values.sample), snapshot.block, values.oldest) : values.tokens.split(",");

  write(`Scout of ${network} at block ${snapshot.block} (${snapshot.timestamp}); ${tokens.length} tokens; quotes are for ${probeHbar} HBAR.\n`);
  write("| Token | Symbol | Keys over holders | Admin key | Fee | Pool HBAR | Top holder % | v1 out | v2 out |");
  write("|---|---|---|---|---|---|---|---|---|");
  const profiles: TokenProfile[] = [];
  const failed: string[] = [];
  for (const token of tokens) {
    try {
      const profile = await profileToken(network, snapshot, token, probeHbar);
      if (profile === null) continue;
      profiles.push(profile);
      write(row(profile));
    } catch (error) {
      failed.push(`${token}: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  const out = values.out ?? `jobs/scout-${network}.json`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify({ network, snapshot, probeHbar, profiles, failed }, null, 2)}\n`);
  write(`\n${profiles.length} profiled, ${failed.length} failed. Written to ${out}.`);
  for (const line of failed) write(`  failed ${line}`);
}

main().catch((error: unknown) => {
  process.stderr.write(`scout failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

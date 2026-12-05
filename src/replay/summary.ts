import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import type { EngineConfig } from "../engine/config";
import type { Verification } from "./verify";

/**
 * What a replay found, as a file. `npm run replay -- --summary runs/<run>/replay.json` writes it, and
 * `publish:traces` takes the run's bid rule from it, so the dashboard names the rule on the word of the
 * run's own founding message and not of whoever published it.
 */

export const replaySummarySchema = z.object({
  format: z.literal(1),
  run: z.string().min(1),
  network: z.enum(["testnet", "mainnet"]),
  /** Where the replay took the engine's config from. */
  configFrom: z.enum(["founding message", "repo defaults"]),
  bidScheme: z.enum(["max_plus_eps", "fixed"]),
  jobs: z.number().int().min(0),
  trainingJobs: z.number().int().min(0),
  mismatches: z.number().int().min(0),
});
export type ReplaySummary = z.infer<typeof replaySummarySchema>;

/** A bid rule in a sentence, as the replay prints it. */
export function describeBids(scheme: EngineConfig["bidScheme"]): string {
  return scheme === "fixed"
    ? "fixed (the paper's released code): a newcomer bids the base bid + ε once, then the base bid like every other mind"
    : "max_plus_eps (the paper's text): a newcomer bids the highest bid present + ε, and keeps that bid for life";
}

export function summariseReplay(verification: Verification, network: ReplaySummary["network"]): ReplaySummary {
  const { replay } = verification;
  return {
    format: 1,
    run: replay.run,
    network,
    configFrom: replay.configFrom,
    bidScheme: replay.config.bidScheme,
    jobs: replay.rows.length,
    trainingJobs: replay.rows.filter((row) => row.mode === "train").length,
    mismatches: verification.mismatches,
  };
}

/** Written beside the file and renamed over it, so a reader never sees half a file. */
export function writeReplaySummary(path: string, summary: ReplaySummary): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(summary, null, 2)}\n`);
  renameSync(temporary, path);
}

/** The summary at `path`, or null when no replay has written one. A file that is there but unreadable is an error. */
export function readReplaySummary(path: string): ReplaySummary | null {
  if (!existsSync(path)) return null;
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error instanceof Error ? error.message : "unreadable"}`);
  }
  const parsed = replaySummarySchema.safeParse(data);
  if (!parsed.success) throw new Error(`${path} is not a replay summary; run the replay again with --summary`);
  return parsed.data;
}

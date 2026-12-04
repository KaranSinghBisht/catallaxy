import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { draftJobs, shuffled, usable, type Candidate } from "../desk/draft";
import type { TokenProfile } from "../desk/scout";
import { snapshotSchema, type DeskJob } from "../desk/types";
import { seededRng } from "../engine/rng";
import { say } from "./report";

/**
 * Drafts the job files from scouted tokens, for the builder to read, edit and approve.
 *
 *   npm run jobs:draft -- --scout jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json
 *
 * Training jobs are live on testnet (real swaps), except depth questions (family E), which are
 * always asked of the scout's block. Held-out jobs are recorded: facts as of the scout's block,
 * trades as dry runs, on testnet and mainnet tokens that no training job uses.
 * It refuses to write over job files that exist; pass --force to redraft. Then run jobs:check.
 */

const scoutSchema = z.object({
  network: z.enum(["testnet", "mainnet"]),
  snapshot: snapshotSchema,
  profiles: z.array(z.custom<TokenProfile>((value) => typeof value === "object" && value !== null && "token" in value)),
});

function readCandidates(paths: readonly string[]): Candidate[] {
  const byToken = new Map<string, Candidate>();
  for (const path of paths) {
    const parsed = scoutSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!parsed.success) throw new Error(`${path} is not a scout file`);
    const { network, snapshot, profiles } = parsed.data;
    for (const profile of profiles) byToken.set(`${network}:${profile.token}`, { network, snapshot, profile });
  }
  return [...byToken.values()];
}

function writeJobs(dir: string, jobs: readonly DeskJob[], force: boolean): void {
  if (existsSync(dir) && readdirSync(dir).some((name) => name.endsWith(".json")) && !force) {
    throw new Error(`${dir} already holds job files; pass --force to draft over them`);
  }
  mkdirSync(dir, { recursive: true });
  for (const job of jobs) writeFileSync(join(dir, `${job.id}.json`), `${JSON.stringify(job, null, 2)}\n`);
}

function table(title: string, jobs: readonly DeskJob[]): void {
  say(`\n${title}\n`);
  say("| Job | Family | Where | Brief |");
  say("|---|---|---|---|");
  for (const job of jobs) say(`| ${job.id} | ${job.family} | ${job.network}, ${job.snapshot === null ? "live" : "recorded"} | ${job.brief} |`);
}

function main(): void {
  const { values } = parseArgs({
    options: {
      scout: { type: "string", default: "jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json" },
      train: { type: "string", default: "30" },
      heldout: { type: "string", default: "20" },
      "heldout-share": { type: "string", default: "0.35" },
      seed: { type: "string", default: "1" },
      out: { type: "string", default: "jobs" },
      force: { type: "boolean", default: false },
    },
  });
  const rng = seededRng(Number(values.seed));
  const candidates = readCandidates(values.scout.split(","));
  // Held-out tokens are set aside first, so no training job ever sees them.
  const testnet = shuffled(candidates.filter((candidate) => candidate.network === "testnet"), rng);
  const cut = Math.floor(testnet.length * Number(values["heldout-share"]));
  const held = [...testnet.slice(0, cut), ...candidates.filter((candidate) => candidate.network === "mainnet")];
  const train = draftJobs(testnet.slice(cut), { prefix: "t", count: Number(values.train), live: true }, rng);
  const heldout = draftJobs(held, { prefix: "h", count: Number(values.heldout), live: false }, rng);
  writeJobs(join(values.out, "train"), train, values.force);
  writeJobs(join(values.out, "heldout"), heldout, values.force);
  const tradeable = candidates.filter((candidate) => usable(candidate.profile)).length;
  say(`Drafted from ${candidates.length} scouted tokens, ${tradeable} of them tradeable (${testnet.length} on testnet, ${cut} of them set aside for held-out jobs; ${held.length - cut} on mainnet).`);
  say("A rejection makes no trade, so it may be about a token that is not tradeable; every other job uses a tradeable one.");
  table(`Training: ${train.length} jobs`, train);
  table(`Held-out: ${heldout.length} jobs`, heldout);
}

try {
  main();
} catch (error) {
  process.stderr.write(`jobs draft failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}

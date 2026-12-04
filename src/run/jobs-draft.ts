import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { DRAFT_FAMILIES, draftJobs, shuffled, usable, type Candidate, type DraftFamily } from "../desk/draft";
import { historyKey, type HistoryBook } from "../desk/draft-review";
import { pctOf, priceDrop, reservesOf } from "../desk/review";
import type { TokenProfile } from "../desk/scout";
import type { DeskJob } from "../desk/types";
import { seededRng } from "../engine/rng";
import { say } from "./report";
import { readHistories, readScout } from "./scout-file";
import { readPlaceMoments } from "./yields-file";
import { feedKey, FEEDS_FILE, readFeedBook, type FeedBook } from "./feeds-file";

/**
 * Drafts the job files from scouted tokens, for the builder to read, edit and approve.
 *
 *   npm run jobs:draft -- --scout jobs/scout-testnet.json,jobs/scout-testnet-v2.json,jobs/scout-mainnet.json
 *
 * Training jobs are live on testnet (real swaps), except depth questions (family E), which are
 * always asked of the scout's block. Held-out jobs are recorded: facts as of the scout's block,
 * trades as dry runs, on testnet and mainnet tokens that no training job uses.
 * Position reviews (family D) need the pool histories next to the scout files: run
 * `npm run scout:history` first. Placements (family C) need `npm run scout:yields`; without its file
 * the blocks hold no placement. Held-out placements are at the newest moment, training's at the earlier ones. It refuses to write over job files that exist; pass --force to
 * redraft. Then run jobs:check.
 *
 * The final run's jobs (spec §12.1), for the builder to play on mainnet with a trained population:
 *
 *   npm run jobs:draft -- --final 10 --out jobs/final
 *
 * They use mainnet tokens only. Vetting, execution and liquidity jobs (A, B, G) are live: real swaps
 * and real liquidity on mainnet. The rest are recorded at the scout's block or the newest yields
 * moment, so they move no tokens. The default pattern is AABBGGCDEF.
 */

/** The scouted tokens, each with Chainlink's view of it from `npm run scout:feeds` when a feed covers it. */
function readCandidates(paths: readonly string[], feeds: FeedBook): Candidate[] {
  const byToken = new Map<string, Candidate>();
  for (const path of paths) {
    const { network, snapshot, profiles } = readScout(path);
    for (const profile of profiles) {
      const feed = feeds[feedKey(network, profile.token, snapshot.block)] ?? null;
      byToken.set(`${network}:${profile.token}`, { network, snapshot, profile: { ...profile, feed } });
    }
  }
  return [...byToken.values()];
}

/** The largest fall in price the candidate's pool history shows, or null without a history. */
function deepestDrop(candidate: Candidate, book: HistoryBook): number | null {
  const source = book.get(historyKey(candidate.network, candidate.profile.token, candidate.snapshot.block));
  const now = source === undefined ? null : reservesOf(source.pools.now);
  if (source === undefined || now === null) return null;
  const drops = source.pools.past.flatMap((pool) => {
    const then = reservesOf(pool);
    return then === null ? [] : [pctOf(priceDrop(then, now))];
  });
  return drops.length === 0 ? null : Math.max(...drops);
}

/**
 * Testnet pools barely move, so the reviews that should end in an exit need mainnet's history. The
 * mainnet tokens with one are ranked by their deepest fall and dealt out in turn, so training and
 * held-out reviews both get falling tokens and never share one. Every other mainnet token stays held out.
 */
function splitMainnet(mainnet: readonly Candidate[], book: HistoryBook): { forTraining: Candidate[]; heldOut: Candidate[] } {
  const ranked = mainnet
    .map((candidate) => ({ candidate, drop: deepestDrop(candidate, book) }))
    .filter((entry): entry is { candidate: Candidate; drop: number } => entry.drop !== null)
    .sort((a, b) => b.drop - a.drop);
  const forTraining = ranked.filter((_, index) => index % 2 === 1).map((entry) => entry.candidate);
  const training = new Set(forTraining.map((candidate) => candidate.profile.token));
  return { forTraining, heldOut: mainnet.filter((candidate) => !training.has(candidate.profile.token)) };
}

/** Each block holds one job of each family; placements (C) need the yields file. */
const WITH_PLACEMENTS: readonly DraftFamily[] = ["A", "B", "C", "D", "E", "F", "G"];
const WITHOUT_PLACEMENTS: readonly DraftFamily[] = ["A", "B", "D", "E", "F", "G"];

/** The families in every block: `--pattern` as letters (such as AABCDEFG), or the default for the files there are. */
function patternOf(text: string | undefined, placements: boolean): readonly DraftFamily[] {
  if (text === undefined) return placements ? WITH_PLACEMENTS : WITHOUT_PLACEMENTS;
  const letters = [...text.toUpperCase()];
  const families = letters.filter((letter): letter is DraftFamily => (DRAFT_FAMILIES as readonly string[]).includes(letter));
  if (letters.length === 0 || families.length !== letters.length) throw new Error("--pattern takes family letters from A to G, such as ABCDEFG");
  if (families.includes("C") && !placements) throw new Error("--pattern asks for placements (C) but there is no yields file: run npm run scout:yields");
  return families;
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

/** The final run's live families: the ones that trade. Guarded moves stay recorded: mainnet has no client account. */
const FINAL_LIVE: readonly DraftFamily[] = ["A", "B", "G"];
const FINAL_PATTERN = "AABBGGCDEF";

interface FinalDraft {
  readonly count: number;
  readonly candidates: readonly Candidate[];
  readonly histories: HistoryBook;
  readonly moments: ReturnType<typeof readPlaceMoments>;
  readonly pattern: string | undefined;
  readonly out: string;
  readonly force: boolean;
  readonly seed: number;
}

function draftFinal(final: FinalDraft): void {
  if (!Number.isInteger(final.count) || final.count < 1 || final.count > 30) throw new Error("--final takes a number of jobs from 1 to 30");
  const mainnet = final.candidates.filter((candidate) => candidate.network === "mainnet");
  if (mainnet.length === 0) throw new Error("no mainnet tokens were scouted: pass a mainnet scout file with --scout");
  const pattern = patternOf(final.pattern ?? FINAL_PATTERN, final.moments.length > 0);
  const plan = { prefix: "f", count: final.count, live: true, liveNetwork: "mainnet", liveFamilies: FINAL_LIVE, histories: final.histories, pattern, placements: final.moments.slice(0, 1) } as const;
  const jobs = draftJobs(mainnet, plan, seededRng(final.seed));
  writeJobs(final.out, jobs, final.force);
  say(`Drafted ${jobs.length} jobs for the final run from ${mainnet.length} mainnet tokens; ${jobs.filter((job) => job.snapshot === null).length} of them live on mainnet.`);
  table(`Final run: ${jobs.length} jobs`, jobs);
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
      yields: { type: "string", default: "jobs/yields-mainnet.json" },
      pattern: { type: "string" },
      final: { type: "string" },
      feeds: { type: "string", default: FEEDS_FILE },
    },
  });
  const rng = seededRng(Number(values.seed));
  const candidates = readCandidates(values.scout.split(","), readFeedBook(values.feeds));
  const histories = readHistories(values.scout.split(","));
  if (values.final !== undefined) {
    const moments = existsSync(values.yields) ? readPlaceMoments(values.yields) : [];
    const out = values.out === "jobs" ? "jobs/final" : values.out;
    draftFinal({ count: Number(values.final), candidates, histories, moments, pattern: values.pattern, out, force: values.force, seed: Number(values.seed) });
    return;
  }
  // Held-out tokens are set aside first, so no training job ever sees them.
  const testnet = shuffled(candidates.filter((candidate) => candidate.network === "testnet"), rng);
  const cut = Math.floor(testnet.length * Number(values["heldout-share"]));
  const { forTraining, heldOut } = splitMainnet(candidates.filter((candidate) => candidate.network === "mainnet"), histories);
  const held = [...testnet.slice(0, cut), ...heldOut];
  const moments = existsSync(values.yields) ? readPlaceMoments(values.yields) : [];
  const pattern = patternOf(values.pattern, moments.length > 0);
  const placing = { trainingMoments: moments.slice(1), heldOutMoments: moments.slice(0, 1) };
  const shape = { pattern };
  const train = draftJobs(testnet.slice(cut), { prefix: "t", count: Number(values.train), live: true, histories, reviewExtra: forTraining, ...shape, placements: placing.trainingMoments }, rng);
  const heldout = draftJobs(held, { prefix: "h", count: Number(values.heldout), live: false, histories, ...shape, placements: placing.heldOutMoments }, rng);
  writeJobs(join(values.out, "train"), train, values.force);
  writeJobs(join(values.out, "heldout"), heldout, values.force);
  const tradeable = candidates.filter((candidate) => usable(candidate.profile)).length;
  say(`Drafted from ${candidates.length} scouted tokens, ${tradeable} of them tradeable (${testnet.length} on testnet, ${cut} of them set aside for held-out jobs; ${heldOut.length} on mainnet held out, ${forTraining.length} lent to training's position reviews).`);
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

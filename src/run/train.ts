import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { toEngineJob } from "../desk/worlds";
import { trainJob, type EconomyState, type SeedMind } from "../engine/economy";
import type { EngineConfig } from "../engine/config";
import type { DeskJob } from "../desk/types";
import { StopRun } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { requireProvider } from "../model/client";
import { formatUsd } from "../model/spend";
import { assembleRun, openEconomy, type Run } from "./assemble";
import { ensureFloat } from "./float";
import { openMessage, revealMessage, ruleSalt } from "./commit";
import { runConfig } from "./config";
import { engineEnvSchema, ensEnvSchema, hederaEnvSchema, loadEnv, modelEnvSchema } from "./env";
import { RunFiles } from "./files";
import { loadJobs } from "./jobs";
import { balanceLines, checkBalances, jobLine, mean, say, withNetworkBalances } from "./report";

/**
 * Plays training jobs on Hedera testnet: real accounts, real settlement, real swaps.
 *
 *   npm run train -- --run pilot --jobs jobs/train --limit 10
 *   npm run train -- --run dry-1 --jobs jobs/train --model scripted --dry
 *
 * A run is resumed from runs/<run>/state.json if it exists. --model scripted uses the expert that
 * reads the hidden rule (pipeline tests only). --dry makes every trade a dry run.
 *
 * Stopping is safe at any moment: the state on file always matches the network. If the saved
 * ledger and the network ever disagree at a start, the command stops; --trust-chain takes the
 * network's balances and records the adjustment.
 */

interface Played {
  readonly number: number;
  readonly id: string;
  readonly family: string;
  readonly scoreBp: number;
  readonly void: boolean;
  readonly end: string;
}

function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      ens: { type: "boolean", default: false },
      run: { type: "string" },
      jobs: { type: "string", default: "jobs/train" },
      limit: { type: "string" },
      model: { type: "string", default: "claude" },
      dry: { type: "boolean", default: false },
      think: { type: "boolean", default: false },
      "max-minds": { type: "string", default: "24" },
      "trust-chain": { type: "boolean", default: false },
      seed: { type: "string", default: "1" },
    },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.model !== "claude" && values.model !== "scripted") throw new Error("--model is claude or scripted");
  return { ...values, run: values.run, model: values.model as "claude" | "scripted" };
}

async function playAll(run: Run, files: RunFiles, start: EconomyState, todo: ReturnType<typeof loadJobs>, seedHex: string, config: EngineConfig, seed: number) {
  let state = start;
  const played: Played[] = [];
  for (const job of todo) {
    const salt = ruleSalt(seedHex, job.id);
    try {
      await run.chain.publish("jobs", openMessage(job, salt));
      const next = await trainJob(state, toEngineJob(job), run.ports, config, seededRng(seed * 10_000 + state.jobsRun + 1));
      await run.chain.publish("jobs", revealMessage(job, salt));
      state = next.state;
      const { record } = next;
      files.saveJob("train", `${String(record.number).padStart(3, "0")}-${job.id}`, { job: { ...job, rule: undefined }, rule: job.rule, salt, record });
      files.saveState(state);
      files.finishJob();
      played.push({ number: record.number, id: job.id, family: job.family, scoreBp: record.verdict.scoreBp, void: record.void, end: record.end });
      say(jobLine(job, record, state.minds.length, run.meter));
      if (next.stopped !== null) {
        say(`Stopped after job ${job.id}: ${next.stopped}. The job is complete; births that needed the model were skipped.`);
        break;
      }
    } catch (error) {
      if (!(error instanceof StopRun)) throw error;
      say(`Stopped before job ${job.id}: ${error.message}`);
      break;
    }
  }
  return { state, played };
}

/** At a restart the saved ledger must equal the network. If it does not, stop, or take the network's figures when told to. */
async function agreeWithNetwork(run: Run, files: RunFiles, state: EconomyState, network: "testnet" | "mainnet", trustChain: boolean): Promise<EconomyState> {
  const check = await checkBalances(run, state, network);
  for (const line of balanceLines(check)) say(line);
  if (check.equal) return state;
  if (!trustChain) throw new Error("the saved ledger and the network disagree (see above). Rerun with --trust-chain to take the network's balances, or start a new run");
  const adjusted = withNetworkBalances(state, check.rows);
  files.saveSummary(`adjustment-after-${String(state.jobsRun).padStart(3, "0")}`, { reason: "--trust-chain", rows: check.rows.filter((row) => row.network !== row.ledger) });
  files.saveState(adjusted);
  say("Took the network's balances; the adjustment is on file.");
  return adjusted;
}

/** A run's jobs to play, and what the run needs around them. Shared by `train` and the final run. */
export interface Session {
  readonly name: string;
  readonly network: "testnet" | "mainnet";
  readonly model: "claude" | "scripted";
  readonly run: Run;
  readonly files: RunFiles;
  readonly jobs: readonly DeskJob[];
  readonly config: EngineConfig;
  readonly seedHex: string;
  readonly seed: number;
  readonly limit: number | undefined;
  readonly trustChain: boolean;
  /** Before the economy is founded or resumed: makes sure the house can found it. */
  readonly beforeFounding: () => Promise<string[]>;
  /** Before the first job, with the jobs about to be played: tops up the float or checks it. */
  readonly beforeJobs: (todo: readonly DeskJob[]) => Promise<string[]>;
  /** The founders of a final run, copied from a trained run; layer 1's founders otherwise. */
  readonly carried?: { readonly seeds: readonly SeedMind[]; readonly from: string };
}

/** Founds or resumes the economy, plays the jobs, and checks every balance against the ledger. */
export async function playSession(session: Session): Promise<void> {
  const { run, files, config, network } = session;
  for (const line of await session.beforeFounding()) say(line);
  const first = await openEconomy(run, files, config, network, session.carried);
  const { resumed } = first;
  say(`Run ${session.name} on ${network}: ${resumed ? `resumed after ${first.state.jobsRun} jobs` : "economy founded"}; ${first.state.minds.length} minds; house ${run.house.id.toString()}, desk ${run.desk.id.toString()}.`);
  if (first.cutShort !== null) say(`Job ${first.cutShort} was cut short after it had settled. It counts as played; its record and any births that were still due are missing.`);
  const opened = resumed ? await agreeWithNetwork(run, files, first.state, network, session.trustChain) : first.state;

  const remaining = session.jobs.slice(opened.jobsRun);
  const todo = session.limit === undefined ? remaining : remaining.slice(0, session.limit);
  for (const line of await session.beforeJobs(todo)) say(line);
  const { state, played } = await playAll(run, files, opened, todo, session.seedHex, config, session.seed);

  const balances = await checkBalances(run, state, network);
  const summary = {
    run: session.name,
    network,
    model: session.model,
    jobsPlayed: played.length,
    jobsRunInAll: state.jobsRun,
    meanScore: mean(played.map((job) => job.scoreBp)) / 10_000,
    passed: played.filter((job) => job.scoreBp >= 6_000).length,
    voided: played.filter((job) => job.void).length,
    minds: state.minds.length,
    dead: state.dead.length,
    spend: run.meter === null ? null : { ...run.meter.totals, byKind: run.meter.byKind() },
    balancesEqualLedger: balances.equal,
    played,
  };
  files.saveSummary(`summary-after-${String(state.jobsRun).padStart(3, "0")}`, summary);
  say(`\nPlayed ${played.length} jobs: mean score ${summary.meanScore.toFixed(2)}, ${summary.passed} passed (score ≥ 0.6), ${summary.voided} void. ${state.minds.length} minds alive, ${state.dead.length} dead.`);
  if (run.meter !== null) say(`Model spend this run: ${formatUsd(run.meter.totals.nano)} over ${run.meter.totals.calls} calls; today ${formatUsd(run.meter.todayNano)}.`);
  for (const line of balanceLines(balances)) say(line);
  if (!balances.equal) process.exitCode = 1;
}

export async function train(argv: string[]): Promise<void> {
  const args = options(argv);
  const ens = args.ens ? loadEnv(ensEnvSchema) : undefined;
  const env = loadEnv(hederaEnvSchema);
  const modelEnv = loadEnv(modelEnvSchema);
  if (args.model === "claude") requireProvider(modelEnv);
  const jobs = loadJobs(args.jobs);
  const files = new RunFiles(`runs/${args.run}`);
  const config = runConfig(loadEnv(engineEnvSchema), { maxPopulation: Number(args["max-minds"]) });
  const run = await assembleRun({ env, modelEnv, ens, runName: args.run, files, jobs, model: args.model, liveTrades: !args.dry, settings: { think: args.think } });
  try {
    await playSession({
      name: args.run,
      network: env.HEDERA_NETWORK,
      model: args.model,
      run,
      files,
      jobs,
      config,
      seedHex: env.MIND_SEED,
      seed: Number(args.seed),
      limit: args.limit === undefined ? undefined : Number(args.limit),
      trustChain: args["trust-chain"],
      // The house must be able to found the economy; the desk is funded once the jobs to play are known.
      beforeFounding: () => ensureFloat(env, run, [], false),
      beforeJobs: async (todo) => (args.dry ? [] : ensureFloat(env, run, todo, true)),
    });
  } finally {
    await run.close();
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  train(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`train failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

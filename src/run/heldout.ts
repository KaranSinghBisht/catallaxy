import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { summarise, type JobScore, type Pass } from "../baseline/passes";
import type { DeskJob } from "../desk/types";
import { toEngineJob } from "../desk/worlds";
import type { EngineConfig } from "../engine/config";
import { testJob, type EconomyState } from "../engine/economy";
import { StopRun } from "../engine/ports";
import { DEFAULT_MODEL_SETTINGS } from "../model/anthropic";
import { requireProvider } from "../model/client";
import { formatUsd } from "../model/spend";
import { assembleRun, openEconomy, type Run } from "./assemble";
import { ensureFloat } from "./float";
import { openMessage, ruleSalt } from "./commit";
import { runConfig } from "./config";
import { engineEnvSchema, ensEnvSchema, hederaEnvSchema, loadEnv, modelEnvSchema } from "./env";
import { RunFiles } from "./files";
import { mergePasses, passSummaryName } from "./heldout-merge";
import { loadJobs } from "./jobs";
import { jobLine, say } from "./report";

/**
 * Plays the held-out jobs with everything frozen: minds act on their existing bids, no money
 * moves, nobody is born or dies, and every trade is a dry run at the recorded quote.
 *
 *   npm run heldout -- --run main --jobs jobs/heldout --label gen0 --repeat 3
 *
 * Run it before training (it founds the economy if needed) and again after, with another label.
 * The passes can also run side by side, one process each, and be combined afterwards:
 *
 *   npm run heldout -- --run main --jobs jobs/heldout --label gen0 --repeat 3 --pass 1   (founds the economy)
 *   npm run heldout -- --run main --jobs jobs/heldout --label gen0 --repeat 3 --pass 2   (once pass 1 has)
 *   npm run heldout -- --run main --jobs jobs/heldout --label gen0 --repeat 3 --merge
 */

function parseOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      ens: { type: "boolean", default: false },
      run: { type: "string" },
      jobs: { type: "string", default: "jobs/heldout" },
      label: { type: "string" },
      repeat: { type: "string", default: "3" },
      pass: { type: "string" },
      merge: { type: "boolean", default: false },
      model: { type: "string", default: "claude" },
      think: { type: "boolean", default: false },
    },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.label === undefined || !/^[a-z0-9]{1,8}$/.test(values.label)) throw new Error("--label is required: up to 8 lowercase letters or digits, for example gen0");
  if (values.model !== "claude" && values.model !== "scripted") throw new Error("--model is claude or scripted");
  const repeat = Number(values.repeat);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 9) throw new Error("--repeat is a number of passes from 1 to 9");
  const pass = values.pass === undefined ? null : Number(values.pass);
  if (pass !== null && !(Number.isInteger(pass) && pass >= 1 && pass <= repeat)) throw new Error(`--pass names one pass, from 1 to --repeat (${repeat})`);
  if (pass !== null && values.merge) throw new Error("--pass plays one pass and --merge combines the passes: give one of them");
  const model: "claude" | "scripted" = values.model;
  return { ...values, run: values.run, label: values.label, model, repeat, pass };
}

type Options = ReturnType<typeof parseOptions>;

interface PassContext {
  readonly run: Run;
  readonly state: EconomyState;
  readonly jobs: readonly DeskJob[];
  readonly label: string;
  readonly seed: string;
  readonly files: RunFiles;
  readonly config: EngineConfig;
}

/** Plays every job once as pass `repeat`; when the run must stop, keeps what it played and says so. */
async function playPass(context: PassContext, repeat: number): Promise<{ pass: Pass; stopped: boolean }> {
  const { run, state, label, files } = context;
  const scores: JobScore[] = [];
  for (const job of context.jobs) {
    // Each pass gets its own job ids, so ties are broken afresh and the topics tell the passes apart.
    const played = { ...job, id: `${job.id}-${label}-r${repeat}` };
    try {
      await run.chain.publish("jobs", openMessage(played, ruleSalt(context.seed, job.id)));
      const record = await testJob(state, toEngineJob(played), run.ports, context.config);
      files.saveJob(`heldout-${label}-r${repeat}`, job.id, { job: { ...played, rule: undefined }, record });
      scores.push({ id: job.id, family: job.family, scoreBp: record.verdict.scoreBp, end: record.end });
      say(jobLine(played, record, state.minds.length, run.meter));
    } catch (error) {
      if (!(error instanceof StopRun)) throw error;
      say(`Stopped at ${played.id}: ${error.message}`);
      return { pass: { repeat, scores }, stopped: true };
    }
  }
  return { pass: { repeat, scores }, stopped: false };
}

/** The passes one call plays: all of them in order, or the one --pass names. */
const passNumbers = (options: Options): number[] =>
  options.pass === null ? Array.from({ length: options.repeat }, (_, index) => index + 1) : [options.pass];

function summaryLine(summary: ReturnType<typeof summarise>): string {
  return `${summary.completePasses} complete passes. Mean score ${summary.meanOfPasses.toFixed(3)} (lowest pass ${summary.lowestPass?.toFixed(3) ?? "–"}, highest ${summary.highestPass?.toFixed(3) ?? "–"}).`;
}

function merge(options: Options, files: RunFiles): void {
  const jobs = loadJobs(options.jobs);
  const summary = mergePasses(files, options.run, options.label, options.repeat, jobs.length);
  say(`Held-out "${options.label}" for run ${options.run}: combined passes 1 to ${options.repeat}. ${summaryLine(summary)}`);
}

export async function heldout(args: string[]): Promise<void> {
  const values = parseOptions(args);
  const files = new RunFiles(`runs/${values.run}`);
  if (values.merge) return merge(values, files);
  // Passes side by side: only pass 1 may found the economy, so a later pass needs it founded already.
  if (values.pass !== null && values.pass > 1 && files.loadState() === null) {
    throw new Error(`run ${values.run} has no economy yet: pass 1 founds it, so start pass ${values.pass} once pass 1 has`);
  }
  const ens = values.ens ? loadEnv(ensEnvSchema) : undefined;
  const env = loadEnv(hederaEnvSchema);
  const modelEnv = loadEnv(modelEnvSchema);
  if (values.model === "claude") requireProvider(modelEnv);
  const jobs = loadJobs(values.jobs);
  const config = runConfig(loadEnv(engineEnvSchema));
  const run = await assembleRun({ env, modelEnv, ens, runName: values.run, files, jobs, model: values.model, liveTrades: false, settings: { think: values.think } });
  try {
    // A run's first held-out pass founds its economy, which the house pays for: fill the house first, as
    // training does. Run-1 and run-2 founded on what the house had left; run-3 would have started on 10 HBAR.
    if (env.HEDERA_NETWORK === "testnet") for (const line of await ensureFloat(env, run, [], false)) say(line);
    const { state } = await openEconomy(run, files, config, env.HEDERA_NETWORK);
    const numbers = passNumbers(values);
    say(`Held-out "${values.label}" for run ${values.run}: ${jobs.length} jobs, pass ${numbers.join(", ")} of ${values.repeat}, after ${state.jobsRun} training jobs, ${state.minds.length} minds.`);
    const context: PassContext = { run, state, jobs, label: values.label, seed: env.MIND_SEED, files, config };
    const passes: Pass[] = [];
    for (const repeat of numbers) {
      const { pass, stopped } = await playPass(context, repeat);
      passes.push(pass);
      if (stopped) break;
    }
    const model = values.model === "scripted" ? "scripted" : DEFAULT_MODEL_SETTINGS.model;
    const summary = summarise(passes, jobs.length,
      { run: values.run, model, spend: run.meter?.totals ?? null },
      { label: values.label, agent: "economy", afterTrainingJobs: state.jobsRun },
    );
    files.saveSummary(values.pass === null ? `heldout-${values.label}` : passSummaryName(values.label, values.pass), summary);
    say(`\n${summaryLine(summary)}`);
    if (run.meter !== null) say(`Model spend: ${formatUsd(run.meter.totals.nano)} over ${run.meter.totals.calls} calls.`);
  } finally {
    await run.close();
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  heldout(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`heldout failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

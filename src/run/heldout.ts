import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { summarise, type JobScore, type Pass } from "../baseline/passes";
import { toEngineJob } from "../desk/worlds";
import { engineConfig } from "../engine/config";
import { testJob } from "../engine/economy";
import { StopRun } from "../engine/ports";
import { DEFAULT_MODEL_SETTINGS } from "../model/anthropic";
import { requireProvider } from "../model/client";
import { formatUsd } from "../model/spend";
import { assembleRun, openEconomy } from "./assemble";
import { ensureFloat } from "./float";
import { openMessage, ruleSalt } from "./commit";
import { ensEnvSchema, hederaEnvSchema, loadEnv, modelEnvSchema } from "./env";
import { RunFiles } from "./files";
import { loadJobs } from "./jobs";
import { jobLine, say } from "./report";

/**
 * Plays the held-out jobs with everything frozen: minds act on their existing bids, no money
 * moves, nobody is born or dies, and every trade is a dry run at the recorded quote.
 *
 *   npm run heldout -- --run main --jobs jobs/heldout --label gen0 --repeat 3
 *
 * Run it before training (it founds the economy if needed) and again after, with another label.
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
      model: { type: "string", default: "claude" },
      think: { type: "boolean", default: false },
    },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.label === undefined || !/^[a-z0-9]{1,8}$/.test(values.label)) throw new Error("--label is required: up to 8 lowercase letters or digits, for example gen0");
  if (values.model !== "claude" && values.model !== "scripted") throw new Error("--model is claude or scripted");
  const model: "claude" | "scripted" = values.model;
  return { ...values, run: values.run, label: values.label, model };
}

export async function heldout(args: string[]): Promise<void> {
  const values = parseOptions(args);
  const ens = values.ens ? loadEnv(ensEnvSchema) : undefined;
  const env = loadEnv(hederaEnvSchema);
  const modelEnv = loadEnv(modelEnvSchema);
  if (values.model === "claude") requireProvider(modelEnv);
  const jobs = loadJobs(values.jobs);
  const files = new RunFiles(`runs/${values.run}`);
  const config = engineConfig();
  const run = await assembleRun({ env, modelEnv, ens, runName: values.run, files, jobs, model: values.model, liveTrades: false, settings: { think: values.think } });
  try {
    // A run's first held-out pass founds its economy, which the house pays for: fill the house first, as
    // training does. Run-1 and run-2 founded on what the house had left; run-3 would have started on 10 HBAR.
    if (env.HEDERA_NETWORK === "testnet") for (const line of await ensureFloat(env, run, [], false)) say(line);
    const { state } = await openEconomy(run, files, config, env.HEDERA_NETWORK);
    say(`Held-out pass "${values.label}" for run ${values.run}: ${jobs.length} jobs × ${values.repeat}, after ${state.jobsRun} training jobs, ${state.minds.length} minds.`);
    const passes: Pass[] = [];
    let stopped = false;
    for (let repeat = 1; repeat <= Number(values.repeat) && !stopped; repeat += 1) {
      const scores: JobScore[] = [];
      for (const job of jobs) {
        // Each pass gets its own job ids, so ties are broken afresh and the topics tell the passes apart.
        const played = { ...job, id: `${job.id}-${values.label}-r${repeat}` };
        try {
          await run.chain.publish("jobs", openMessage(played, ruleSalt(env.MIND_SEED, job.id)));
          const record = await testJob(state, toEngineJob(played), run.ports, config);
          files.saveJob(`heldout-${values.label}-r${repeat}`, job.id, { job: { ...played, rule: undefined }, record });
          scores.push({ id: job.id, family: job.family, scoreBp: record.verdict.scoreBp, end: record.end });
          say(jobLine(played, record, state.minds.length, run.meter));
        } catch (error) {
          if (!(error instanceof StopRun)) throw error;
          say(`Stopped at ${played.id}: ${error.message}`);
          stopped = true;
          break;
        }
      }
      passes.push({ repeat, scores });
    }
    const model = values.model === "scripted" ? "scripted" : DEFAULT_MODEL_SETTINGS.model;
    const summary = summarise(passes, jobs.length,
      { run: values.run, model, spend: run.meter?.totals ?? null },
      { label: values.label, agent: "economy", afterTrainingJobs: state.jobsRun },
    );
    files.saveSummary(`heldout-${values.label}`, summary);
    say(`\n${summary.completePasses} complete passes. Mean score ${summary.meanOfPasses.toFixed(3)} (lowest pass ${summary.lowestPass?.toFixed(3) ?? "–"}, highest ${summary.highestPass?.toFixed(3) ?? "–"}).`);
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

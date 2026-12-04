import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ClaudeChooser, ScriptedChooser, type Chooser } from "../baseline/chooser";
import { requireRecorded } from "../baseline/guard";
import { runPasses, summarise } from "../baseline/passes";
import { type SoloPorts, type SoloRecord } from "../baseline/play";
import { loadBaselineText, soloSystem } from "../baseline/prompt";
import { DeskChecker } from "../desk/checker/index";
import { DEFAULT_LIMITS } from "../desk/guardrails";
import { DeskTools, LAYER_1 } from "../desk/tools/index";
import type { DeskJob } from "../desk/types";
import { engineConfig } from "../engine/config";
import { anthropicClient, AnthropicModel, DEFAULT_MODEL_SETTINGS } from "../model/anthropic";
import { loadPrompts } from "../model/prompts";
import { formatUsd, type SpendMeter } from "../model/spend";
import { recordedWorlds, spendMeterFor } from "./assemble";
import { loadEnv, modelEnvSchema } from "./env";
import { RunFiles } from "./files";
import { loadJobs } from "./jobs";
import { createLogger } from "./log";
import { say } from "./report";

/**
 * The single-agent baseline: one agent with every tool, the same step limit and model, on the
 * recorded held-out jobs, scored by the same checker. No auction, no payments, no accounts and
 * no transaction: it needs no Hedera key, only the public mirror node.
 *
 *   npm run baseline -- --run main --jobs jobs/heldout --repeat 3
 */

const ROLES = LAYER_1.map((tool) => tool.role);

function parseOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      run: { type: "string" },
      jobs: { type: "string", default: "jobs/heldout" },
      repeat: { type: "string", default: "3" },
      model: { type: "string", default: "claude" },
    },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.model !== "claude" && values.model !== "scripted") throw new Error("--model is claude or scripted");
  const model: "claude" | "scripted" = values.model;
  const repeat = Number(values.repeat);
  if (!Number.isInteger(repeat) || repeat < 1) throw new Error("--repeat is a whole number of 1 or more");
  return { run: values.run, jobsDir: values.jobs, repeat, model };
}

function chooserFor(model: "claude" | "scripted", files: RunFiles, tools: DeskTools): { chooser: Chooser; meter: SpendMeter | null } {
  if (model === "scripted") return { chooser: new ScriptedChooser(), meter: null };
  const modelEnv = loadEnv(modelEnvSchema);
  if (modelEnv.ANTHROPIC_API_KEY === undefined) throw new Error("ANTHROPIC_API_KEY is not set in .env (or use --model scripted)");
  const meter = spendMeterFor(modelEnv);
  const prompts = loadPrompts(ROLES);
  const solo = new AnthropicModel({
    client: anthropicClient(modelEnv.ANTHROPIC_API_KEY),
    meter,
    prompts,
    toolFor: (role) => tools.toolFor(role),
    log: createLogger("model"),
    trace: (entry) => files.appendCall(entry),
  });
  const system = soloSystem({ book: prompts, baseline: loadBaselineText(), roles: ROLES, toolDescription: (role) => tools.toolFor(role).description });
  return { chooser: new ClaudeChooser(solo, system), meter };
}

function jobLine(job: DeskJob, record: SoloRecord, meter: SpendMeter | null): string {
  const path = record.evidence.map((item) => `${item.role}${item.ok ? "" : "✗"}`).join(" → ");
  const spend = meter === null ? "" : ` | spent ${formatUsd(meter.totals.nano)}`;
  return `${job.id} [${job.family}] ${path} | ${record.end} | score ${(record.verdict.scoreBp / 10_000).toFixed(2)}${spend}`;
}

export async function baseline(args: string[]): Promise<void> {
  const options = parseOptions(args);
  const jobs = loadJobs(options.jobsDir);
  requireRecorded(jobs);
  const files = new RunFiles(`runs/${options.run}`);
  const config = engineConfig();
  const limits = { ...DEFAULT_LIMITS, allowTokens: [...new Set(jobs.map((job) => job.token))] };
  const worlds = recordedWorlds();
  const tools = new DeskTools(worlds, limits);
  const { chooser, meter } = chooserFor(options.model, files, tools);
  const ports: SoloPorts = { chooser, tools, checker: new DeskChecker(worlds, limits), log: createLogger("baseline"), roles: ROLES };
  const modelName = options.model === "claude" ? DEFAULT_MODEL_SETTINGS.model : "scripted";
  say(`Baseline (one agent, all ${ROLES.length} tools, ${modelName}) for run ${options.run}: ${jobs.length} jobs × ${options.repeat}.`);
  const prefix = options.model === "scripted" ? "baseline-scripted" : "baseline";
  const passes = await runPasses(jobs, options.repeat, ports, config, {
    onJob: (repeat, job, record) => {
      files.saveSummary(`${prefix}-r${repeat}/${job.id}`, { brief: job.brief, steps: record.steps, evidence: record.evidence, end: record.end, verdict: record.verdict });
      say(jobLine(job, record, meter));
    },
    onStop: (job, reason) => say(`Stopped at ${job.id}: ${reason}`),
  });
  const summary = summarise(passes, jobs.length, { run: options.run, model: modelName, spend: meter === null ? null : meter.totals });
  files.saveSummary(prefix, summary);
  const shown = (value: number | null): string => value?.toFixed(3) ?? "–";
  say(`\n${summary.completePasses} complete passes. Mean score ${summary.meanOfPasses.toFixed(3)} (lowest pass ${shown(summary.lowestPass)}, highest ${shown(summary.highestPass)}).`);
  if (meter !== null) say(`Model spend: ${formatUsd(meter.totals.nano)} over ${meter.totals.calls} calls.`);
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  baseline(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`baseline failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

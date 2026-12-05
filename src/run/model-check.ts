import { evidenceItem, roleMind, SAUCE, vetJob, viewOf } from "../desk/testing";
import { DESK_TOOLS } from "../desk/tools/index";
import { AnthropicModel, type CallTrace } from "../model/anthropic";
import { modelClient, providerLabel, requireProvider } from "../model/client";
import { loadPrompts } from "../model/prompts";
import { formatUsd, HAIKU_5_5, SpendMeter, usd } from "../model/spend";
import { loadEnv, modelEnvSchema } from "./env";
import { createLogger } from "./log";
import { say } from "./report";

/**
 * Three paid calls (well under a cent) to check that the model answers in the shapes the engine
 * needs: a wake-up (with the mind's thought), an action and a new strategy. Nothing touches the chain.
 *
 *   npm run model:check
 */

async function main(): Promise<void> {
  const env = loadEnv(modelEnvSchema);
  say(`Model calls go through ${providerLabel(requireProvider(env))}.`);
  const prompts = loadPrompts(DESK_TOOLS.map((tool) => tool.role));
  const meter = new SpendMeter(HAIKU_5_5, usd(0.05), usd(env.MAX_USD_PER_DAY));
  const toolFor = (role: string) => {
    const tool = DESK_TOOLS.find((candidate) => candidate.role === role);
    if (tool === undefined) throw new Error(`no tool for ${role}`);
    return tool;
  };
  const seen: { thought: string | null } = { thought: null };
  const trace = (entry: CallTrace): void => {
    if (entry.kind === "wake") seen.thought = entry.thought ?? null;
  };
  const model = new AnthropicModel({ client: modelClient(env), meter, prompts, toolFor, log: createLogger("model-check"), trace });
  const mind = { ...roleMind("depth"), genome: prompts.generation0 };
  const job = vetJob({ forbidKeys: ["wipe"], minPoolHbar: 5_000 });
  const view = viewOf(job, [evidenceItem(1, "powers", { token: SAUCE, wipe_key: null, freeze_key: null })], 2);

  const act = await model.wake(mind, view);
  say(`1. Wake-up (depth, step 2): ${String(act)}, thinking ${seen.thought === null ? "nothing (no thought came back)" : JSON.stringify(seen.thought)}`);
  const input = await model.act(mind, view);
  say(`2. Action: ${JSON.stringify(input)}`);
  const accepted = toolFor("depth").input.safeParse(input);
  say(`   The tool ${accepted.success ? "accepts" : "REFUSES"} this input.`);
  const strategy = await model.mutate(mind, { job: view.job, evidence: view.evidence, verdict: { scoreBp: 0, notes: [] } });
  say(`3. A mutated strategy (${strategy.split(/\s+/).length} words): ${strategy}`);
  const { calls, inputTokens, outputTokens, nano } = meter.totals;
  say(`\n${calls} calls, ${inputTokens} tokens in, ${outputTokens} out, ${formatUsd(nano)}.`);
  for (const [kind, totals] of Object.entries(meter.byKind())) say(`   ${kind}: ${totals.inputTokens} in, ${totals.outputTokens} out`);
}

main().catch((error: unknown) => {
  process.stderr.write(`model check failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

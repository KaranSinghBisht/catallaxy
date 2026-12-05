import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { mirrorBalance } from "../chain/mirror";
import { DESK_TOOLS } from "../desk/tools/index";
import type { DeskJob } from "../desk/types";
import { formatHbar, hbar } from "../engine/money";
import { requireProvider } from "../model/client";
import { loadPrompts } from "../model/prompts";
import { assembleRun, type Run } from "./assemble";
import { runConfig } from "./config";
import { engineEnvSchema, ensEnvSchema, hederaEnvSchema, loadEnv, modelEnvSchema } from "./env";
import { carryPopulation, checkFinal, finalBudget, type Budget } from "./final-plan";
import { deskNeed, ensureFloat } from "./float";
import { RunFiles } from "./files";
import { loadJobs } from "./jobs";
import { say } from "./report";
import { playSession } from "./train";

/**
 * The final run (spec §12.1): the population a testnet run trained plays a few jobs on mainnet, with
 * real money. The builder funds and starts it; nothing in the code starts it.
 *
 *   CATALLAXY_ENV=.env.mainnet npm run final -- --run final-1 --from run-2 --jobs jobs/final --real-money --max-hbar 120
 *
 * `.env.mainnet` holds the mainnet funding account, its key and a seed of its own (see README); the
 * rest comes from `.env`. Without CATALLAXY_ENV the same command rehearses on testnet (no --real-money).
 *
 * Founders: every living mind of --from with its strategy and bid, plus a new mind for each role it
 * lacks. On mainnet the funding account creates the house with the budget printed first, the house
 * creates the desk, and nothing is topped up later: a resumed run that is short says what to send.
 */

function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      run: { type: "string" },
      from: { type: "string" },
      jobs: { type: "string", default: "jobs/final" },
      "real-money": { type: "boolean", default: false },
      "max-hbar": { type: "string" },
      ens: { type: "boolean", default: false },
      model: { type: "string", default: "claude" },
      dry: { type: "boolean", default: false },
      think: { type: "boolean", default: false },
      limit: { type: "string" },
      seed: { type: "string", default: "1" },
      "trust-chain": { type: "boolean", default: false },
    },
  });
  const name = /^[a-z0-9-]{1,30}$/;
  if (values.run === undefined || !name.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.from === undefined || !name.test(values.from)) throw new Error("--from is required: the trained run whose population plays");
  if (values.model !== "claude" && values.model !== "scripted") throw new Error("--model is claude or scripted");
  const maxHbar = values["max-hbar"] === undefined ? null : Number(values["max-hbar"]);
  if (maxHbar !== null && !(maxHbar > 0)) throw new Error("--max-hbar is a positive number of HBAR");
  return { ...values, run: values.run, from: values.from, model: values.model as "claude" | "scripted", maxHbar };
}

function planLines(seeds: number, carried: number, jobs: readonly DeskJob[], budget: Budget): string[] {
  const live = jobs.filter((job) => job.snapshot === null).length;
  return [
    `Founders: ${seeds} minds, ${carried} of them copied from the trained run and ${seeds - carried} new for roles it lacks.`,
    `Jobs: ${jobs.length}, ${live} of them live (real trades).`,
    `Budget: the house ${formatHbar(budget.house)} (founding, births, fees), the desk ${formatHbar(budget.desk)} (live trades and their fees); in all ${formatHbar(budget.total)}.`,
  ];
}

/** On mainnet nothing is topped up: a resumed run that is short stops and says what to send. */
async function checkFloat(run: Run, todo: readonly DeskJob[]): Promise<string[]> {
  const desk = (await mirrorBalance("mainnet", run.desk.id.toString())) ?? 0;
  const house = (await mirrorBalance("mainnet", run.house.id.toString())) ?? 0;
  const needDesk = deskNeed(todo);
  const needHouse = todo.length * hbar(2);
  const lines = [`Float: the house holds ${formatHbar(house)}, the desk ${formatHbar(desk)}; the jobs need about ${formatHbar(needHouse)} and ${formatHbar(needDesk)}.`];
  if (desk < needDesk) throw new Error(`the desk ${run.desk.id.toString()} is short of ${formatHbar(needDesk - desk)}: send it that much, then start again`);
  if (house < needHouse) throw new Error(`the house ${run.house.id.toString()} is short of ${formatHbar(needHouse - house)}: send it that much, then start again`);
  return lines;
}

export async function final(argv: string[]): Promise<void> {
  const args = options(argv);
  const env = loadEnv(hederaEnvSchema);
  const network = env.HEDERA_NETWORK;
  const modelEnv = loadEnv(modelEnvSchema);
  if (args.model === "claude") requireProvider(modelEnv);
  const ens = args.ens ? loadEnv(ensEnvSchema) : undefined;
  const jobs = loadJobs(args.jobs);
  const config = runConfig(loadEnv(engineEnvSchema));
  const trained = new RunFiles(`runs/${args.from}`).loadState();
  if (trained === null) throw new Error(`runs/${args.from} has no state: name a run that has trained`);
  const roles = [...DESK_TOOLS.map((tool) => tool.role)];
  const carried = carryPopulation(trained, roles, loadPrompts(roles).generation0, config.maxPopulation);
  const budget = finalBudget(carried.seeds.length, jobs, config);
  checkFinal(network, args["real-money"], jobs, budget, args.maxHbar === null ? null : hbar(args.maxHbar));
  for (const line of planLines(carried.seeds.length, carried.sources.filter((source) => source !== null).length, jobs, budget)) say(line);

  const files = new RunFiles(`runs/${args.run}`);
  const funding = { house: budget.house + budget.desk, desk: budget.desk };
  const settings = { think: args.think };
  const run = await assembleRun({ env, modelEnv, ens, runName: args.run, files, jobs, model: args.model, liveTrades: !args.dry, allowMainnet: args["real-money"], funding, settings });
  files.saveSummary("origin", { from: args.from, network, founders: carried.seeds.map((seed, index) => ({ role: seed.role, copies: carried.sources[index] ?? null })), budget });
  const testnet = network === "testnet";
  try {
    await playSession({
      name: args.run,
      network,
      model: args.model,
      run,
      files,
      jobs,
      config,
      seedHex: env.MIND_SEED,
      seed: Number(args.seed),
      limit: args.limit === undefined ? undefined : Number(args.limit),
      trustChain: args["trust-chain"],
      carried: { seeds: carried.seeds, from: args.from },
      beforeFounding: async () => (testnet ? ensureFloat(env, run, [], false) : []),
      beforeJobs: async (todo) => (testnet ? (args.dry ? [] : ensureFloat(env, run, todo, true)) : checkFloat(run, todo)),
    });
  } finally {
    await run.close();
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  final(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`final failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

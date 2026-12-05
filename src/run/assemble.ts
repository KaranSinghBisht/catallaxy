import { existsSync } from "node:fs";
import type { Hex } from "viem";
import { join } from "node:path";
import { readDeployment } from "../chain/deployment";
import { deskKey, evmAddressOf, mindKey } from "../chain/keys";
import { connectChain, connectDesk, type Desk, type House } from "../chain/setup";
import type { HederaChain } from "../chain/hedera";
import { mirrorBalance } from "../chain/mirror";
import { DeskChecker } from "../desk/checker/index";
import { LiveFacts } from "../desk/facts";
import { DEFAULT_LIMITS, type DeskLimits } from "../desk/guardrails";
import { liveScheduleOps } from "../desk/live-mover";
import { LiveProvider } from "../desk/live-provider";
import { LiveTrader } from "../desk/live-trader";
import { dryScheduleOps, openMover, type ScheduleOps } from "../desk/mover";
import { DeskTools, DESK_TOOLS } from "../desk/tools/index";
import { DryProvider } from "../desk/provider";
import { DryTrader } from "../desk/trader";
import type { DeskJob } from "../desk/types";
import { JobWorlds } from "../desk/worlds";
import type { EngineConfig } from "../engine/config";
import { foundEconomy, refillRoles, type EconomyState, type SeedMind } from "../engine/economy";
import { foundingMessage } from "../engine/messages";
import { hbar } from "../engine/money";
import type { EngineLog, MindRecord, ModelPort, Ports, RegistryPort } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { AnthropicModel, type ModelSettings } from "../model/anthropic";
import { modelClient } from "../model/client";
import { loadPrompts, type PromptBook } from "../model/prompts";
import { ScriptedModel } from "../model/scripted";
import { daySpendFile, HAIKU_5_5, SpendMeter, usd } from "../model/spend";
import { FileRegistry } from "../registry/file";
import type { EnsEnv, HederaEnv, ModelEnv } from "./env";
import type { RunFiles } from "./files";
import { createLogger } from "./log";

/** Puts a run together: the chain, the desk, the model and the files. Shared by the run commands. */

export interface RunSetup {
  readonly env: HederaEnv;
  readonly modelEnv: ModelEnv;
  readonly ens?: EnsEnv | undefined;
  /** Names the population: its keys, its accounts and its folder. */
  readonly runName: string;
  readonly files: RunFiles;
  readonly jobs: readonly DeskJob[];
  /** "claude" for real minds; "scripted" for the expert that reads the rule (pipeline tests only). */
  readonly model: "claude" | "scripted";
  /** false: every trade is a dry run at the quote, whatever the job says. */
  readonly liveTrades: boolean;
  readonly settings?: Partial<ModelSettings>;
  /** Set only by the final run's --real-money: lets the run trade on mainnet. */
  readonly allowMainnet?: boolean;
  /** What the house and the desk are created with if they do not exist yet, in tinybars. Default: test HBAR. */
  readonly funding?: { readonly house: number; readonly desk: number };
}

export interface Run {
  readonly ports: Ports;
  readonly chain: HederaChain;
  readonly house: House;
  readonly desk: Desk;
  readonly prompts: PromptBook;
  readonly meter: SpendMeter | null;
  close(): Promise<void>;
}

/** The test HBAR the house starts with if it has to be created, and the desk's float. */
const HOUSE_FUND = hbar(200);
const DESK_FUND = hbar(25);

/**
 * The client whose signature guarded moves (family F) wait for: its account from the deployment file.
 * A run with live guarded moves refuses to start without one.
 */
function clientAccountFor(setup: RunSetup): string | null {
  const live = setup.liveTrades && setup.jobs.some((job) => job.family === "F" && job.snapshot === null);
  if (!live) return null;
  const account = readDeployment(setup.env.HEDERA_NETWORK).client;
  if (account === undefined) throw new Error(`no client account on ${setup.env.HEDERA_NETWORK} for guarded moves: run npx tsx spikes/07-schedule.ts first`);
  return account;
}

function worldsFor(setup: RunSetup, desk: Desk): JobWorlds {
  const network = setup.env.HEDERA_NETWORK;
  const clientAccount = clientAccountFor(setup);
  const liveMoves = (): ScheduleOps | null =>
    clientAccount === null ? null : liveScheduleOps({ client: desk.client, adminKey: deskKey(setup.env.MIND_SEED), clientAccount, deskAccount: desk.id.toString() });
  return new JobWorlds((job) => {
    const live = job.snapshot === null;
    if (live && job.network !== network) throw new Error(`job ${job.id} is live on ${job.network} but this run is on ${network}`);
    const facts = new LiveFacts(job.network, job.snapshot);
    if (!live || !setup.liveTrades) return { facts, trader: new DryTrader(facts), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts) };
    const allowMainnet = setup.allowMainnet === true;
    const trader = new LiveTrader({ network, client: desk.client, trader: desk.evmAddress, facts, allowMainnet });
    const provider = job.family === "G" ? new LiveProvider({ network, client: desk.client, owner: desk.id, provider: desk.evmAddress, allowMainnet }) : new DryProvider(facts);
    return { facts, trader, provider, mover: openMover(job, (job.family === "F" ? liveMoves() : null) ?? dryScheduleOps(job)) };
  });
}

/** Worlds for recorded jobs only: facts read at the job's snapshot, every trade a dry run, no chain. */
export function recordedWorlds(): JobWorlds {
  return new JobWorlds((job) => {
    if (job.snapshot === null) throw new Error(`job ${job.id} is live; only recorded jobs can be replayed`);
    const facts = new LiveFacts(job.network, job.snapshot);
    return { facts, trader: new DryTrader(facts), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts) };
  });
}

/** A meter with the run and day caps from the environment; the day's spend persists in a file. */
export function spendMeterFor(modelEnv: ModelEnv): SpendMeter {
  const day = daySpendFile(".catallaxy/spend.json");
  return new SpendMeter(HAIKU_5_5, usd(modelEnv.MAX_USD_PER_RUN), usd(modelEnv.MAX_USD_PER_DAY), day.spentToday, day.save);
}

function modelFor(setup: RunSetup, prompts: PromptBook, tools: DeskTools): { model: ModelPort; meter: SpendMeter | null } {
  if (setup.model === "scripted") return { model: new ScriptedModel(), meter: null };
  const meter = spendMeterFor(setup.modelEnv);
  const model = new AnthropicModel({
    client: modelClient(setup.modelEnv),
    meter,
    prompts,
    toolFor: (role) => tools.toolFor(role),
    log: createLogger("model"),
    trace: (entry) => setup.files.appendCall(entry),
    ...(setup.settings === undefined ? {} : { settings: setup.settings }),
  });
  return { model, meter };
}

async function registryFor(setup: RunSetup, log: EngineLog): Promise<{ registry: RegistryPort; close?: () => Promise<void> }> {
  const dir = setup.files.dir;
  const file = new FileRegistry(`${dir}/registry.json`);
  if (setup.ens === undefined) return { registry: file };
  const { openRunEns } = await import("./ens");
  // A run that has played before is a restart: ENS is then checked against the lineage topic.
  const resumed = existsSync(join(dir, "state.json"));
  // Each new name is registered to the mind's own address, the alias of the account its key controls.
  const { MIND_SEED: seed, HEDERA_NETWORK: network } = setup.env;
  const ownerOf = (record: MindRecord) => evmAddressOf(mindKey(seed, record.serial, setup.runName)) as Hex;
  return openRunEns({ env: setup.ens, runName: setup.runName, dir, network, file, log, resumed, ownerOf });
}

export async function assembleRun(setup: RunSetup): Promise<Run> {
  if (setup.env.HEDERA_NETWORK === "mainnet" && setup.allowMainnet !== true) {
    throw new Error("this command runs on testnet; on mainnet only the final run plays, started by the builder with npm run final -- --real-money");
  }
  const { chain, house } = await connectChain(setup.env, setup.runName, setup.funding?.house ?? HOUSE_FUND);
  const desk = await connectDesk(setup.env, house, setup.funding?.desk ?? DESK_FUND);
  const limits: DeskLimits = { ...DEFAULT_LIMITS, allowTokens: [...new Set(setup.jobs.map((job) => job.token))] };
  const worlds = worldsFor(setup, desk);
  const tools = new DeskTools(worlds, limits);
  const prompts = loadPrompts(DESK_TOOLS.map((tool) => tool.role));
  const { model, meter } = modelFor(setup, prompts, tools);
  const log = createLogger("engine");
  const closeClients = () => {
    desk.client.close();
    house.client.close();
  };
  const { registry, close } = await registryFor(setup, log).catch((error: unknown) => {
    closeClients();
    throw error;
  });
  const ports: Ports = {
    model,
    tools,
    checker: new DeskChecker(worlds, limits),
    chain,
    registry,
    log,
    checkpoint: async (state, jobId) => setup.files.saveCheckpoint(state, jobId),
  };
  return {
    ports,
    chain,
    house,
    desk,
    prompts,
    meter,
    close: async () => {
      try {
        await close?.();
      } finally {
        closeClients();
      }
    },
  };
}

/** Layer 1's founders: one mind per role and a second reporter, all with the same generic strategy. */
export function founders(prompts: PromptBook): SeedMind[] {
  return [...DESK_TOOLS.map((tool) => tool.role), "reporter"].map((role) => ({ role, genome: prompts.generation0, terminal: role === "reporter" }));
}

export interface Opened {
  readonly state: EconomyState;
  readonly resumed: boolean;
  /** A job that an earlier start cut short after it had settled, or null. */
  readonly cutShort: string | null;
}

/** Resumes the run from its state file, or founds the economy: with layer 1's founders, or with `seeds` carried from a trained run. */
export async function openEconomy(
  run: Run,
  files: RunFiles,
  config: EngineConfig,
  network: HederaEnv["HEDERA_NETWORK"],
  carried?: { readonly seeds: readonly SeedMind[]; readonly from: string },
): Promise<Opened> {
  const saved = files.loadState();
  if (saved !== null) {
    for (const mind of saved.minds) await run.chain.restore(mind);
    const cutShort = files.takeUnfinished();
    // A job cut short between a burial and its refill leaves a needed role empty.
    const state = cutShort === null ? saved : await refillRoles(saved, run.ports, config, seededRng(saved.jobsRun));
    files.saveState(state);
    files.finishJob();
    return { state, resumed: true, cutShort };
  }
  const float = (await mirrorBalance(network, run.house.id.toString())) ?? 0;
  const seeds = carried?.seeds ?? founders(run.prompts);
  // Before the founders are born, so that a stranger can replay the run from the topics alone.
  await run.chain.publish("jobs", foundingMessage(config, seeds, float, carried?.from));
  const state = await foundEconomy(seeds, float, config, run.ports);
  files.saveState(state);
  return { state, resumed: false, cutShort: null };
}

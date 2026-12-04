import type { DeskJob } from "../desk/types";
import type { EngineConfig } from "../engine/config";
import type { EconomyState, SeedMind } from "../engine/economy";
import { hbar } from "../engine/money";
import type { MindId } from "../engine/types";
import { deskNeed } from "./float";

/**
 * The final run (spec §12.1): the population a testnet run trained plays a few live jobs on mainnet.
 * Pure parts: which minds found it, what it costs, and the checks before anything is sent.
 */

export interface Carried {
  readonly seeds: readonly SeedMind[];
  /** For each founder in order: the mind of the trained run it copies, or null for a new generation-0 mind. */
  readonly sources: readonly (MindId | null)[];
}

/**
 * The trained population as founders: every living mind in serial order, with its role, strategy and
 * bid, then a generation-0 mind for each role it lacks (a role added after that run started).
 */
export function carryPopulation(state: EconomyState, roles: readonly string[], generation0: string, maxPopulation: number): Carried {
  const living = [...state.minds].sort((a, b) => a.serial - b.serial);
  const seeds: SeedMind[] = living.map((mind) => ({ role: mind.role, genome: mind.genome, terminal: mind.terminal, bid: mind.bid }));
  const sources: (MindId | null)[] = living.map((mind) => mind.id);
  for (const role of roles) {
    if (seeds.some((seed) => seed.role === role)) continue;
    seeds.push({ role, genome: generation0, terminal: role === "reporter", bid: null });
    sources.push(null);
  }
  if (!seeds.some((seed) => seed.terminal)) throw new Error("the trained population has no mind that closes a job (a reporter)");
  if (seeds.length > maxPopulation) throw new Error(`the population would found with ${seeds.length} minds, above the limit of ${maxPopulation}`);
  return { seeds, sources };
}

/**
 * What the house spent per training job in run-1 on testnet, about 1.7 HBAR: births, deletions,
 * topic messages and settlements. Mainnet's fees in HBAR are lower; births cost the same.
 */
const HOUSE_PER_JOB = hbar(2);
/** Creating an account costs $0.05 (Hedera's fee schedule); 1 HBAR covers it at any price above $0.05. */
const ACCOUNT_FEE = hbar(1);
/** Three topics, the founding message and slack. */
const HOUSE_SLACK = hbar(5);

export interface Budget {
  /** What the house needs for founding, births, fees and the jobs, in tinybars; it also passes `desk` on. */
  readonly house: number;
  /** What the desk needs for every live trade, fees included, in tinybars. */
  readonly desk: number;
  /** What the funding account sends: the house's creation, which funds the desk. */
  readonly total: number;
}

export function finalBudget(founders: number, jobs: readonly DeskJob[], config: EngineConfig): Budget {
  const house = founders * (config.initialWealth + ACCOUNT_FEE) + jobs.length * HOUSE_PER_JOB + HOUSE_SLACK;
  const desk = deskNeed(jobs);
  return { house, desk, total: house + desk };
}

/**
 * Before anything is sent: a mainnet run needs --real-money and a budget under --max-hbar, and every
 * job must be on the run's network. A testnet rehearsal must not be given --real-money, so the flag
 * can never be typed by habit.
 */
export function checkFinal(network: "testnet" | "mainnet", realMoney: boolean, jobs: readonly DeskJob[], budget: Budget, maxTinybars: number | null): void {
  if (network === "mainnet" && !realMoney) throw new Error("the .env names mainnet: pass --real-money to spend real HBAR, or use a testnet .env to rehearse");
  if (network === "testnet" && realMoney) throw new Error("--real-money is for mainnet, but the .env names testnet");
  const elsewhere = jobs.find((job) => job.network !== network);
  if (elsewhere !== undefined) throw new Error(`job ${elsewhere.id} is on ${elsewhere.network}, but this run is on ${network}`);
  if (network === "mainnet" && maxTinybars === null) throw new Error("pass --max-hbar: the most this run may take from the funding account");
  if (maxTinybars !== null && budget.total > maxTinybars) {
    throw new Error(`the run needs up to ${budget.total / 1e8} HBAR, above --max-hbar ${maxTinybars / 1e8}: raise it or play fewer jobs`);
  }
}

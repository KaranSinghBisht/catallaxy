import {
  bankruptcyBirth,
  canAddMind,
  minPopulationBirth,
  newborn,
  periodicBirth,
  periodicBirthsDue,
  roleRefills,
  type BirthOrder,
  type BirthReason,
} from "./births";
import type { EngineConfig } from "./config";
import { closeAccount, openAccount } from "./ledger";
import { birthMessage, deathMessage, recordOf } from "./messages";
import { StopRun, type BirthContext, type Ports } from "./ports";
import type { Rng } from "./rng";
import type { Ledger, Mind, MindId } from "./types";

/** Deaths and births between jobs: the ledger change and the matching on-chain and registry writes. */

export interface Population {
  readonly minds: readonly Mind[];
  readonly ledger: Ledger;
  readonly nextSerial: number;
}

export interface BirthRecord {
  readonly mind: Mind;
  readonly reason: BirthReason;
}

export interface DeathRecord {
  readonly mind: MindId;
  readonly cause: "job" | "rent";
}

/** What every step of one between-jobs cycle needs. */
export interface Cycle {
  readonly jobId: string;
  readonly ports: Ports;
  readonly config: EngineConfig;
  readonly rng: Rng;
  readonly initialRoles: readonly string[];
  readonly context: BirthContext;
  /**
   * Births and deaths come after a job has settled, so nothing here may abandon the job. When the
   * model can no longer be called (a spend cap, say), the reason is put here: births that need the
   * model are skipped, the job is finished, and the caller stops the run.
   */
  readonly halt: { reason: string | null };
  /** Reports a population that matches the chain, after each write that moved money or accounts. */
  readonly save: (pop: Population) => Promise<void>;
}

/** The public record of a birth: the lineage message and the registry entry. */
export async function announceBirth(mind: Mind, reason: string, jobId: string | null, ports: Ports): Promise<void> {
  const account = ports.chain.accountOf(mind.id);
  await ports.chain.publish("lineage", birthMessage(mind, reason, jobId, account));
  await ports.registry.put(recordOf(mind, "alive", account));
}

/** The child's prompt. Without the model, a refill of a protected role copies its source; any other birth is skipped. */
async function newGenome(order: BirthOrder, cycle: Cycle): Promise<string | null> {
  const { model, log } = cycle.ports;
  const withoutModel = order.reason === "role_refill" ? order.source.genome : null;
  if (cycle.halt.reason !== null) return withoutModel;
  try {
    return order.method === "mutate"
      ? await model.mutate(order.source, cycle.context)
      : await model.amend(order.source, cycle.context);
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    if (error instanceof StopRun) {
      cycle.halt.reason = error.message;
      log.warn("the model is unavailable; the job is finished without it", { reason: error.message });
    } else {
      log.warn("birth prompt failed", { source: order.source.id, method: order.method, error: reason });
    }
    return withoutModel;
  }
}

/** Adds one newborn, unless the population is at its cap (a refill of a protected role ignores the cap). */
export async function bear(
  pop: Population,
  order: BirthOrder,
  cycle: Cycle,
): Promise<{ pop: Population; birth: BirthRecord } | null> {
  if (order.reason !== "role_refill" && !canAddMind(pop.minds.length, cycle.config)) return null;
  const genome = await newGenome(order, cycle);
  if (genome === null) return null;
  const mind = newborn(order, genome, pop.nextSerial);
  const amount = cycle.config.initialWealth;
  await cycle.ports.chain.openAccount(mind, amount);
  const next: Population = {
    minds: [...pop.minds, mind],
    ledger: openAccount(pop.ledger, mind.id, amount),
    nextSerial: pop.nextSerial + 1,
  };
  await cycle.save(next);
  await announceBirth(mind, order.reason, cycle.jobId, cycle.ports);
  return { pop: next, birth: { mind, reason: order.reason } };
}

/** Removes bankrupt minds: their accounts are deleted and whatever they hold goes to the house. */
async function bury(pop: Population, bankrupts: readonly Mind[], cause: DeathRecord["cause"], cycle: Cycle) {
  let next = pop;
  for (const mind of bankrupts) {
    const account = cycle.ports.chain.accountOf(mind.id);
    await cycle.ports.chain.closeAccount(mind.id);
    next = { ...next, ledger: closeAccount(next.ledger, mind.id), minds: next.minds.filter((other) => other.id !== mind.id) };
    await cycle.save(next);
    await cycle.ports.chain.publish("lineage", deathMessage(mind.id, cause, cycle.jobId));
    await cycle.ports.registry.put(recordOf(mind, "bankrupt", account));
  }
  return next;
}

/** Buries the bankrupt and at once re-creates any protected role that died out with them. */
export async function removeBankrupts(
  pop: Population,
  bankrupts: readonly Mind[],
  cause: DeathRecord["cause"],
  cycle: Cycle,
): Promise<{ pop: Population; births: BirthRecord[] }> {
  if (bankrupts.length === 0) return { pop, births: [] };
  let next: Population = await bury(pop, bankrupts, cause, cycle);
  const births: BirthRecord[] = [];
  const refills = roleRefills(bankrupts, next.minds, cycle.initialRoles, cycle.config, cycle.rng);
  for (const order of refills) {
    const born = await bear(next, order, cycle);
    if (born === null) continue;
    next = born.pop;
    births.push(born.birth);
  }
  return { pop: next, births };
}

/**
 * The births at the end of a job, decided one at a time because each newborn changes who is
 * richest and how much room is left: one draw per bankruptcy, then the periodic births, then
 * top-ups to the minimum population.
 */
export async function birthRound(
  pop: Population,
  bankrupts: readonly Mind[],
  jobNumber: number,
  cycle: Cycle,
): Promise<{ pop: Population; births: BirthRecord[] }> {
  const { config, rng } = cycle;
  let next = pop;
  const births: BirthRecord[] = [];
  const tryBirth = async (order: BirthOrder | null): Promise<boolean> => {
    const born = order === null ? null : await bear(next, order, cycle);
    if (born === null) return false;
    next = born.pop;
    births.push(born.birth);
    return true;
  };

  for (const bankrupt of bankrupts) {
    await tryBirth(bankruptcyBirth(bankrupt, next.minds, next.ledger, config, rng));
  }
  if (periodicBirthsDue(jobNumber, config)) {
    for (let i = 0; i < config.birthsPerInterval && canAddMind(next.minds.length, config); i += 1) {
      await tryBirth(periodicBirth(next.minds, next.ledger, config, rng));
    }
  }
  while (await tryBirth(minPopulationBirth(next.minds, next.ledger, config))) {
    // Each pass adds one mind, so this ends at the minimum population or the cap.
  }
  return { pop: next, births };
}

import type { EngineConfig } from "./config";
import { balanceOf } from "./ledger";
import { pick, type Rng } from "./rng";
import type { Ledger, Mind } from "./types";

/**
 * Who is born, from whom and why. This file only decides; the new prompt itself comes from the
 * model (see ports.ts), and the economy adds the newborn.
 *
 * Mutate: a child of a rich mind with one more general skill in its prompt.
 * Amend: a child of a failed mind with its prompt rewritten from what went wrong.
 * A child keeps its parent's role, starts with W0 and has no bid.
 */

export type BirthReason = "bankruptcy" | "role_refill" | "periodic" | "min_population";

export interface BirthOrder {
  readonly method: "mutate" | "amend";
  readonly source: Mind;
  readonly reason: BirthReason;
}

function extreme(minds: readonly Mind[], ledger: Ledger, sign: 1 | -1): Mind | null {
  let best: Mind | null = null;
  for (const mind of minds) {
    if (best === null) {
      best = mind;
      continue;
    }
    const diff = (balanceOf(ledger, mind.id) - balanceOf(ledger, best.id)) * sign;
    if (diff > 0 || (diff === 0 && mind.serial < best.serial)) best = mind;
  }
  return best;
}

/** The richest living mind; the oldest wins a tie. */
export function richest(minds: readonly Mind[], ledger: Ledger): Mind | null {
  return extreme(minds, ledger, 1);
}

/** The poorest living mind; the oldest wins a tie. */
export function poorest(minds: readonly Mind[], ledger: Ledger): Mind | null {
  return extreme(minds, ledger, -1);
}

export function canAddMind(population: number, config: EngineConfig): boolean {
  return config.maxPopulation <= 0 || population < config.maxPopulation;
}

function protectedRoles(initialRoles: readonly string[], config: EngineConfig): readonly string[] {
  return config.protectedRoles === "all_initial" ? initialRoles : config.protectedRoles;
}

/**
 * A protected role with nobody left alive is re-created at once, as an amended child of a mind of
 * that role that just went bankrupt.
 */
export function roleRefills(
  bankrupts: readonly Mind[],
  living: readonly Mind[],
  initialRoles: readonly string[],
  config: EngineConfig,
  rng: Rng,
): BirthOrder[] {
  const alive = new Set(living.map((mind) => mind.role));
  const orders: BirthOrder[] = [];
  for (const role of [...new Set(protectedRoles(initialRoles, config))].sort()) {
    if (alive.has(role)) continue;
    const candidates = bankrupts.filter((mind) => mind.role === role);
    if (candidates.length === 0) continue;
    orders.push({ method: "amend", source: pick(candidates, rng), reason: "role_refill" });
  }
  return orders;
}

/** One draw per bankruptcy: mutate the richest, amend the bankrupt mind, or nothing. */
export function bankruptcyBirth(
  bankrupt: Mind,
  living: readonly Mind[],
  ledger: Ledger,
  config: EngineConfig,
  rng: Rng,
): BirthOrder | null {
  const draw = rng.next();
  if (draw < config.pMutateOnBankruptcy) {
    const parent = richest(living, ledger);
    return parent === null ? null : { method: "mutate", source: parent, reason: "bankruptcy" };
  }
  if (draw < config.pMutateOnBankruptcy + config.pAmendOnBankruptcy) {
    return { method: "amend", source: bankrupt, reason: "bankruptcy" };
  }
  return null;
}

/** `jobNumber` counts training jobs from 1. */
export function periodicBirthsDue(jobNumber: number, config: EngineConfig): boolean {
  return config.birthInterval > 0 && config.birthsPerInterval > 0 && jobNumber % config.birthInterval === 0;
}

/** One periodic birth: mutate the richest, or else amend the poorest. */
export function periodicBirth(
  living: readonly Mind[],
  ledger: Ledger,
  config: EngineConfig,
  rng: Rng,
): BirthOrder | null {
  if (rng.next() < config.pPeriodicMutate) {
    const parent = richest(living, ledger);
    return parent === null ? null : { method: "mutate", source: parent, reason: "periodic" };
  }
  const source = poorest(living, ledger);
  return source === null ? null : { method: "amend", source, reason: "periodic" };
}

/** Below the minimum population, the richest mind is mutated until the minimum is reached. */
export function minPopulationBirth(living: readonly Mind[], ledger: Ledger, config: EngineConfig): BirthOrder | null {
  if (config.minPopulation <= 0 || living.length >= config.minPopulation) return null;
  const parent = richest(living, ledger);
  return parent === null ? null : { method: "mutate", source: parent, reason: "min_population" };
}

export function newbornId(serial: number): string {
  return `m${String(serial).padStart(2, "0")}`;
}

export function newborn(order: BirthOrder, genome: string, serial: number): Mind {
  return {
    id: newbornId(serial),
    serial,
    role: order.source.role,
    genome,
    bid: null,
    generation: order.source.generation + 1,
    parent: order.source.id,
    method: order.method,
    terminal: order.source.terminal,
  };
}

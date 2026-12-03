import type { EngineConfig } from "./config";
import { transfer } from "./ledger";
import { HOUSE, type Ledger, type Mind } from "./types";

/** Rent: a fixed charge on every living mind, paid to the house, so idle minds eventually go bankrupt. */

/** `jobNumber` counts training jobs from 1. */
export function rentDue(jobNumber: number, config: EngineConfig): boolean {
  if (config.rent <= 0 || config.rentInterval <= 0) return false;
  if (jobNumber <= config.rentFreeJobs) return false;
  return jobNumber % config.rentInterval === 0;
}

export function chargeRent(ledger: Ledger, minds: readonly Mind[], config: EngineConfig): Ledger {
  return minds.reduce((next, mind) => transfer(next, mind.id, HOUSE, config.rent), ledger);
}

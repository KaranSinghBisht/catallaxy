import type { EngineConfig } from "./config";
import { balanceOf } from "./ledger";
import type { Ledger, Mind } from "./types";

/** The credit check: which minds are bankrupt at their current wealth. */

export function isBankrupt(wealth: number, config: EngineConfig): boolean {
  return config.bankruptAt === "zero_or_below" ? wealth <= 0 : wealth < 0;
}

export function bankruptMinds(ledger: Ledger, minds: readonly Mind[], config: EngineConfig): Mind[] {
  return minds.filter((mind) => isBankrupt(balanceOf(ledger, mind.id), config));
}

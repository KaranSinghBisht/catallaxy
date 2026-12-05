import type { Hex } from "viem";
import type { RecordKeys, RecordValues } from "./records";

/**
 * Everything the registry needs from ENS, bound to one parent name, its subname registry and one
 * resolver. The real one talks to Sepolia (viem-client.ts); the fake keeps it in memory.
 */
export interface EnsClient {
  /** The name the labels live under, e.g. "train.catallaxy.eth". */
  readonly parent: string;
  /**
   * Registers `label` under the parent if it is not registered yet, pointing at the resolver and
   * owned by `owner` (the writer when none is given). Returns the transaction hash, or null when it
   * was already registered (so a retry is safe; a name keeps the owner it was registered to).
   */
  ensureSubname(label: string, owner?: Hex | null): Promise<Hex | null>;
  /** The current values for a full name. A value that was never set reads as "" (text) or "0x" (address). */
  readRecords(name: string, keys: RecordKeys): Promise<RecordValues>;
  /** Sets the given values on a full name in one transaction and returns its hash. */
  writeRecords(name: string, values: RecordValues): Promise<Hex>;
  /** Every label currently registered under the parent, in the order they were first registered. */
  listLabels(): Promise<readonly string[]>;
}

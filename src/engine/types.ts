/**
 * Core types of the economy. Amounts are integer tinybars everywhere in the engine
 * (1 HBAR = 100,000,000 tinybars); see money.ts.
 */

export type MindId = string;

/** The treasury's key in a ledger. */
export const HOUSE = "house";

/** A mind's ID or HOUSE. */
export type AccountKey = string;

export type BirthMethod = "seed" | "mutate" | "amend";

export interface Mind {
  readonly id: MindId;
  readonly serial: number;
  readonly role: string;
  /** The trainable part of the prompt. Fixed for the mind's life. */
  readonly genome: string;
  /** Tinybars. `null` until the mind is first eligible in an auction (a "novice"). */
  readonly bid: number | null;
  readonly generation: number;
  readonly parent: MindId | null;
  readonly method: BirthMethod;
  /** May bid on a job's closing steps and submit the final answer (the Reporter). */
  readonly terminal: boolean;
}

/** Wealth by account. Immutable: every change returns a new ledger, so a snapshot is just a reference. */
export type Ledger = Readonly<Record<AccountKey, number>>;

export interface StepRecord {
  /** 1-based. */
  readonly step: number;
  readonly awake: readonly MindId[];
  readonly bids: Readonly<Record<MindId, number>>;
  readonly winner: MindId;
  /** The previous step's winner, or HOUSE on the first step. */
  readonly paidTo: AccountKey;
  readonly amount: number;
  /** Hash of the full action text, which is stored off-chain. */
  readonly actionHash: string;
  readonly final: boolean;
}

export type JobEnd = "final_answer" | "step_limit" | "nobody_awake";

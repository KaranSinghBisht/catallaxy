import type { MindRecord } from "./ports";
import { sha256Hex } from "./rng";
import type { Mind, MindId, StepRecord } from "./types";

/**
 * The public messages the engine writes to the topics. Keys are short because a topic message
 * holds at most 1,024 bytes. `v` is the format version.
 */

export type Message = Readonly<Record<string, unknown>>;

export function stepMessage(jobId: string, mode: "train" | "test", record: StepRecord): Message {
  return {
    v: 1,
    t: "step",
    j: jobId,
    m: mode,
    s: record.step,
    /** Every eligible mind's bid; the awake set is its keys. */
    b: record.bids,
    w: record.winner,
    p: record.paidTo,
    x: record.amount,
    h: record.actionHash,
    f: record.final,
  };
}

export function birthMessage(mind: Mind, reason: string, jobId: string | null, account: string): Message {
  return {
    v: 1,
    t: "birth",
    id: mind.id,
    a: account,
    n: mind.serial,
    r: mind.role,
    g: mind.generation,
    by: mind.parent,
    how: mind.method,
    why: reason,
    j: jobId,
    h: sha256Hex(mind.genome),
  };
}

export function deathMessage(mind: MindId, cause: "job" | "rent", jobId: string): Message {
  return { v: 1, t: "death", id: mind, why: cause, j: jobId };
}

export interface JobResult {
  readonly jobId: string;
  readonly mode: "train" | "test";
  readonly scoreBp: number;
  readonly end: string;
  readonly void: boolean;
  readonly transactions: readonly string[];
}

export function resultMessage(result: JobResult): Message {
  return {
    v: 1,
    t: "result",
    j: result.jobId,
    m: result.mode,
    s: result.scoreBp,
    e: result.end,
    void: result.void,
    tx: result.transactions,
  };
}

export function recordOf(mind: Mind, status: MindRecord["status"], account: string): MindRecord {
  return {
    id: mind.id,
    account,
    serial: mind.serial,
    role: mind.role,
    status,
    bid: mind.bid,
    generation: mind.generation,
    parent: mind.parent,
    method: mind.method,
    genomeHash: sha256Hex(mind.genome),
  };
}

import { newbornId } from "./births";
import type { EngineConfig } from "./config";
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

/** What a founder is beyond its birth message: whether it may close a job, and any bid it starts with. */
export interface FoundingSeed {
  readonly role: string;
  readonly terminal: boolean;
  readonly bid?: number | null;
}

/**
 * Posted once, before the founders are born: what a stranger needs, beyond the other messages, to
 * replay the run from the topics alone. `cfg` is the engine's whole configuration; `house` is the
 * float the engine counts the house as holding; `term` names the founders (m01, m02, … in order) that
 * are terminal, and `b` lists every founder's starting bid in that order (`bids: {}` when none has
 * one). Their births follow on the lineage topic.
 *
 * A final run's founders copy the living minds of a trained run, which `from` names. Which founder
 * copies which mind needs no room here: each founder's birth message carries its genome's hash, which
 * equals the copied mind's in that run's own birth messages.
 */
export function foundingMessage(config: EngineConfig, seeds: readonly FoundingSeed[], houseFloat: number, from?: string): Message {
  const ids = seeds.map((_, index) => newbornId(index + 1));
  const bids = seeds.map((seed) => seed.bid ?? null);
  const message: Message = {
    v: 1,
    t: "found",
    cfg: { ...config },
    house: houseFloat,
    seeds: seeds.length,
    term: ids.filter((_, index) => seeds[index]?.terminal === true),
    // Founders with bids are a trained population: their bids as a list in founder order, which keeps
    // 24 of them within one topic message. Layer 1's founders have none, written as before.
    ...(bids.some((bid) => bid !== null) ? { b: bids } : { bids: {} }),
  };
  return from === undefined ? message : { ...message, from };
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

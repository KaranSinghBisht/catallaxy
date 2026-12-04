import type { Topic } from "../engine/ports";

/**
 * What the replay reads, behind two small interfaces: the mirror node implements them for the
 * command (mirror.ts), the fake chain for the tests (fake.ts). Everything here is public.
 */

export interface TopicEntry {
  readonly topic: Topic;
  /** The topic's own sequence number, from 1. */
  readonly sequence: number;
  /** Consensus time "seconds.nanos", where the source knows it. */
  readonly timestamp: string | null;
  /** The decoded JSON body, or `undefined` when the message is not JSON. */
  readonly body: unknown;
}

export interface TopicReader {
  /** Every message on the topic, oldest first. */
  read(topic: Topic): Promise<readonly TopicEntry[]>;
}

export interface ChainLeg {
  readonly account: string;
  /** Tinybars; negative means the account paid. */
  readonly amount: number;
}

export interface ChainTransfer {
  /** The network's result code, "SUCCESS" when it went through. */
  readonly status: string;
  readonly legs: readonly ChainLeg[];
}

export interface ChainAccount {
  readonly balance: number;
  readonly deleted: boolean;
}

export interface ChainReader {
  /** A transaction's HBAR transfers, or `null` if the chain has no such transaction. */
  transaction(id: string): Promise<ChainTransfer | null>;
  /** An account's balance now, or `null` if the chain has no such account. */
  account(id: string): Promise<ChainAccount | null>;
}

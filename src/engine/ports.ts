import type { EconomyState } from "./economy";
import type { Transfer } from "./settlement";
import type { BirthMethod, Mind, MindId } from "./types";

/**
 * The interfaces the engine calls. Each has a real implementation (Anthropic, Hedera, ENS, the
 * desk's tools) and a fake one for tests and the simulation. The engine knows nothing about
 * tokens, prompts or chains beyond these.
 */

export interface Job {
  readonly id: string;
  /** What the minds are told. */
  readonly brief: string;
  /** Anything else the tools and the checker need. The engine never reads it. */
  readonly data?: unknown;
}

/** One action's result, numbered E1, E2, … so later actions and the memo can cite it. */
export interface Evidence {
  readonly n: number;
  readonly step: number;
  readonly mind: MindId;
  readonly role: string;
  readonly input: unknown;
  readonly output: string;
  /** false when the tool rejected the input or failed. */
  readonly ok: boolean;
  /** true when this action submitted the final answer. */
  readonly final: boolean;
}

/** What a mind sees when it decides whether to act, and when it acts. */
export interface JobView {
  readonly job: Job;
  /** 1-based. */
  readonly step: number;
  readonly maxSteps: number;
  readonly evidence: readonly Evidence[];
}

export interface ToolResult {
  readonly output: string;
  readonly ok: boolean;
  readonly final: boolean;
}

export interface Verdict {
  /** 0–10,000. */
  readonly scoreBp: number;
  readonly notes: readonly string[];
}

/** What a birth may learn from: the job that just ended. */
export interface BirthContext {
  readonly job: Job;
  readonly evidence: readonly Evidence[];
  readonly verdict: Verdict;
}

export interface ModelPort {
  /** "Should you act, given the current state?" */
  wake(mind: Mind, view: JobView): Promise<boolean>;
  /** The input for the mind's one tool. */
  act(mind: Mind, view: JobView): Promise<unknown>;
  /** A new prompt: the parent's plus one general skill. */
  mutate(parent: Mind, context: BirthContext): Promise<string>;
  /** A new prompt: the source's, rewritten from what went wrong. */
  amend(source: Mind, context: BirthContext): Promise<string>;
}

export interface ToolsPort {
  /** Runs the mind's one tool. A rejected input is a result with `ok: false`, not an exception. */
  run(mind: Mind, input: unknown, view: JobView): Promise<ToolResult>;
}

export interface CheckerPort {
  score(job: Job, evidence: readonly Evidence[]): Promise<Verdict>;
}

export type Topic = "jobs" | "steps" | "lineage";

export interface ChainPort {
  /** A new account for the mind, funded by the house. */
  openAccount(mind: Mind, amount: number): Promise<void>;
  /** Deletes the account; whatever it holds goes to the house. */
  closeAccount(mind: MindId): Promise<void>;
  /** The living mind's public account on the chain, for example "0.0.1234". */
  accountOf(mind: MindId): string;
  /** Executes the transfers and returns their transaction IDs. */
  settle(memo: string, transfers: readonly Transfer[]): Promise<readonly string[]>;
  publish(topic: Topic, message: Readonly<Record<string, unknown>>): Promise<void>;
}

export interface MindRecord {
  readonly id: MindId;
  /** The mind's account on the chain. It stays in the record after the account is deleted. */
  readonly account: string;
  readonly serial: number;
  readonly role: string;
  readonly status: "alive" | "bankrupt";
  readonly bid: number | null;
  readonly generation: number;
  readonly parent: MindId | null;
  readonly method: BirthMethod;
  readonly genomeHash: string;
}

export interface RegistryPort {
  /** Creates or updates the mind's public record. */
  put(record: MindRecord): Promise<void>;
}

export interface EngineLog {
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export interface Ports {
  readonly model: ModelPort;
  readonly tools: ToolsPort;
  readonly checker: CheckerPort;
  readonly chain: ChainPort;
  readonly registry: RegistryPort;
  readonly log: EngineLog;
  /**
   * Called during a training job after every chain write that moved money or accounts, with a
   * state that matches the chain at that moment and already counts the job. A caller that saves
   * it can restart from there if the job is cut short. The job's births and record may be missing.
   */
  readonly checkpoint?: (state: EconomyState, jobId: string) => Promise<void>;
}

/**
 * Thrown by a port to stop the whole run cleanly (for example when the spend cap is reached).
 * Any other error from the model or a tool only spoils that one action.
 */
export class StopRun extends Error {
  override readonly name = "StopRun";
}

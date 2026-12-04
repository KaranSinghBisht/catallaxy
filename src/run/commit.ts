import { createHmac } from "node:crypto";
import type { DeskJob } from "../desk/types";
import type { Message } from "../engine/messages";
import { sha256Hex } from "../engine/rng";

/**
 * A job's hidden rule is committed to before the job and revealed after it, so anyone can check
 * that the rule a job was scored against is the one fixed beforehand.
 */

/** JSON with object keys in sorted order, so the same rule always hashes the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
}

/** A per-job salt derived from the run's secret seed: unguessable before the reveal, the same on every run. */
export function ruleSalt(seedHex: string, jobId: string): string {
  return createHmac("sha256", Buffer.from(seedHex, "hex")).update(`catallaxy/v1/salt/${jobId}`).digest("hex").slice(0, 32);
}

export function ruleCommitment(rule: unknown, salt: string): string {
  return sha256Hex(`${salt}:${canonical(rule)}`);
}

/** Posted to the `jobs` topic before the job: the brief and the commitment, not the rule. */
export function openMessage(job: DeskJob, salt: string): Message {
  return { v: 1, t: "job", j: job.id, f: job.family, k: job.token, n: job.network, at: job.snapshot?.block ?? null, brief: job.brief, c: ruleCommitment(job.rule, salt) };
}

/** Posted after the job (for held-out jobs, after the final test): the rule and its salt. */
export function revealMessage(job: DeskJob, salt: string): Message {
  return { v: 1, t: "rule", j: job.id, rule: job.rule, salt };
}

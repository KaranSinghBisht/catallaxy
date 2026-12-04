import type { EngineConfig } from "../engine/config";
import type { Findings } from "./findings";
import type { JobsMsg, LineageMsg, ResultMsg, RunMessages, StepMsg } from "./messages";

/**
 * The order of play, from the jobs topic: each result closes a job, which is replayed from its step
 * and lineage messages. A job opened with no result is either retried later (nothing moved) or a gap.
 */

export interface JobPlan {
  readonly jobId: string;
  readonly result: ResultMsg;
  /** The steps of the attempt that the result closes. */
  readonly steps: readonly StepMsg[];
  readonly lineage: readonly LineageMsg[];
}

export type PlanItem =
  | { readonly kind: "job"; readonly plan: JobPlan }
  /** Opened, never closed. `later`: other jobs have results after it, so the replay cannot go on past it. */
  | { readonly kind: "open"; readonly jobId: string; readonly later: boolean };

function groupBy<T extends { readonly j: string | null }>(items: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (item.j === null) continue;
    const group = groups.get(item.j) ?? [];
    group.push(item);
    groups.set(item.j, group);
  }
  return groups;
}

/** Splits a job's steps into attempts: a new attempt starts wherever the step number does not go up. */
function attempts(steps: readonly StepMsg[]): StepMsg[][] {
  const split: StepMsg[][] = [];
  for (const step of steps) {
    const current = split.at(-1);
    const last = current?.at(-1);
    if (current === undefined || last === undefined || step.s <= last.s) split.push([step]);
    else current.push(step);
  }
  return split;
}

/** What happened to a job opened at `index`: closed by a result, opened again, or neither. */
function fateOf(jobs: readonly JobsMsg[], index: number, jobId: string): "result" | "retried" | "open" {
  const next = jobs.slice(index + 1).find((message) => (message.t === "result" || message.t === "job") && message.j === jobId);
  if (next === undefined) return "open";
  return next.t === "result" ? "result" : "retried";
}

function checkAttempts(jobId: string, found: number, opens: number, config: EngineConfig, findings: Findings): void {
  if (found <= 1) return;
  if (found <= opens) {
    findings.note(jobId, `${found - 1} earlier attempt(s) stopped before settlement and moved nothing; the last attempt is replayed`);
  } else if (config.maxTrials > 1) {
    findings.mismatch(jobId, "the job was replayed after a void attempt; the earlier attempts' scores are not public, so the replay cannot follow them");
  } else {
    findings.mismatch(jobId, `the step numbers start again ${found - 1} time(s) within one attempt`);
  }
}

export function planRun(messages: RunMessages, config: EngineConfig, findings: Findings): PlanItem[] {
  const steps = groupBy(messages.steps);
  const lineage = groupBy(messages.lineage);
  const items: PlanItem[] = [];
  const opens = new Map<string, number>();
  const closed = new Set<string>();
  for (const [index, message] of messages.jobs.entries()) {
    if (message.t === "job") {
      opens.set(message.j, (opens.get(message.j) ?? 0) + 1);
      const fate = fateOf(messages.jobs, index, message.j);
      if (fate === "retried") findings.note(message.j, `opened at jobs #${message.seq} and opened again later: an attempt that stopped before settlement`);
      if (fate === "open") items.push({ kind: "open", jobId: message.j, later: messages.jobs.slice(index + 1).some((other) => other.t === "result") });
    }
    if (message.t !== "result") continue;
    if (closed.has(message.j)) findings.mismatch(message.j, `a second result for the job (jobs #${message.seq})`);
    closed.add(message.j);
    const tries = attempts(steps.get(message.j) ?? []);
    checkAttempts(message.j, tries.length, opens.get(message.j) ?? 0, config, findings);
    items.push({ kind: "job", plan: { jobId: message.j, result: message, steps: tries.at(-1) ?? [], lineage: lineage.get(message.j) ?? [] } });
  }
  const known = new Set(messages.jobs.flatMap((message) => (message.t === "job" || message.t === "result" ? [message.j] : [])));
  for (const id of [...steps.keys()].filter((key) => !known.has(key))) findings.mismatch(id, "step messages for a job that was never opened");
  for (const id of [...lineage.keys()].filter((key) => !known.has(key) && key !== "restart")) findings.mismatch(id, "lineage messages for a job that was never opened");
  return items;
}

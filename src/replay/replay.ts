import type { EngineConfig } from "../engine/config";
import { LedgerError } from "../engine/ledger";
import { MoneyError } from "../engine/money";
import type { Mind } from "../engine/types";
import { Findings } from "./findings";
import { foundRun, type Founded, type ReplayState } from "./founding";
import { replayTestJob, replayTrainJob, type JobRow } from "./job";
import type { RunMessages } from "./messages";
import { planRun, type JobPlan } from "./plan";

/**
 * Replays a run from its public messages alone, job by job, with the engine's own functions.
 * Comparing the result with the chain's transactions and balances is a separate, async step
 * (onchain.ts), so this part needs nothing but the messages.
 */

export interface Replay {
  readonly run: string;
  readonly config: EngineConfig;
  readonly configFrom: Founded["configFrom"];
  readonly houseFloat: number | null;
  readonly founders: readonly Mind[];
  readonly rows: readonly JobRow[];
  /** After the last job replayed. */
  readonly state: ReplayState;
  /** The job at which the replay had to stop following the money, or null if it got to the end. */
  readonly stoppedAt: string | null;
  /** Jobs after `stoppedAt` that were not replayed. */
  readonly skipped: readonly string[];
  /** Jobs opened with no result yet. */
  readonly open: readonly string[];
  readonly messages: RunMessages;
  readonly findings: Findings;
}

type Played = { readonly state: ReplayState; readonly row: JobRow } | null;

/** One job; an error from the engine's money functions means the record cannot be followed, and is reported as such. */
function replayOne(state: ReplayState, plan: JobPlan, config: EngineConfig, findings: Findings): Played {
  const book = findings.of(plan.jobId);
  try {
    if (plan.result.m === "test") return { state, row: replayTestJob(state, plan, config, book) };
    return replayTrainJob(state, plan, config, book);
  } catch (error) {
    if (!(error instanceof LedgerError || error instanceof MoneyError || error instanceof RangeError)) throw error;
    book.mismatch(`the replay cannot follow this job: ${error.message}`);
    return null;
  }
}

function checkRestarts(messages: RunMessages, stoppedAt: string | null, findings: Findings): void {
  const restarts = messages.lineage.filter((message) => message.j === "restart");
  if (restarts.length === 0) return;
  const text = `${restarts.length} lineage message(s) from a restart after a job cut short; the replay does not follow restarts`;
  if (stoppedAt === null) findings.mismatch(null, text);
  else findings.note(null, text);
}

export function replayRun(messages: RunMessages, defaults: EngineConfig, findings: Findings = new Findings()): Replay {
  const ours = messages.counts.jobs.ours + messages.counts.steps.ours + messages.counts.lineage.ours;
  if (ours === 0) findings.mismatch(null, `no message on the three topics belongs to run "${messages.run}"`);
  for (const text of messages.malformed) findings.mismatch(null, `malformed message: ${text}`);
  const founded = foundRun(messages, defaults, findings);
  let state = founded.state;
  const rows: JobRow[] = [];
  const skipped: string[] = [];
  const open: string[] = [];
  let stoppedAt: string | null = null;
  for (const item of planRun(messages, founded.config, findings)) {
    const jobId = item.kind === "job" ? item.plan.jobId : item.jobId;
    if (stoppedAt !== null) {
      if (item.kind === "job") skipped.push(jobId);
    } else if (item.kind === "open" && !item.later) {
      open.push(jobId);
      findings.note(jobId, "opened with no result yet: in progress, or stopped before it settled");
    } else if (item.kind === "open") {
      findings.mismatch(jobId, "opened with no result, and later jobs follow: the replay cannot tell whether it settled, so it stops following the money here");
      stoppedAt = jobId;
    } else {
      const played = replayOne(state, item.plan, founded.config, findings);
      if (played === null) stoppedAt = jobId;
      else {
        state = played.state;
        rows.push(played.row);
      }
    }
  }
  checkRestarts(messages, stoppedAt, findings);
  const { config, configFrom, houseFloat } = founded;
  return { run: messages.run, config, configFrom, houseFloat, founders: founded.state.minds, rows, state, stoppedAt, skipped, open, messages, findings };
}

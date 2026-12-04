import type { DeskJob } from "../desk/types";
import type { JobsMsg } from "../replay/messages";
import { ruleCommitment } from "./commit";

/**
 * Which held-out rules a run still owes a reveal. A training job's rule is revealed straight after
 * the job. A held-out job is played again later, so its rule stays sealed until the last held-out
 * pass is over; then every pass's commitment can be checked by anyone.
 */

/** A held-out pass plays job `h01` as `h01-<label>-r<n>`. */
const PLAYED = /^(.+)-[a-z0-9]{1,8}-r\d+$/;

export interface Reveal {
  /** The id the job was opened under on the jobs topic. */
  readonly playedId: string;
  readonly job: DeskJob;
}

export interface RevealPlan {
  readonly reveals: readonly Reveal[];
  /** Opened held-out jobs whose posted commitment this seed and job file do not reproduce. */
  readonly refused: readonly string[];
}

/**
 * The held-out jobs this run opened and has not revealed, in the order they were opened. A job is
 * revealed only if the job file's rule and this run's salt give the commitment already on the
 * topic. If they do not (the job file was edited, or the seed is another run's), a reveal would
 * only publish a mismatch, so the job is listed in `refused` and nothing is sent for it.
 */
export function planReveals(messages: readonly JobsMsg[], heldout: ReadonlyMap<string, DeskJob>, saltOf: (jobId: string) => string): RevealPlan {
  const owed = new Map<string, { job: DeskJob; commitment: string }>();
  for (const message of messages) {
    if (message.t === "rule") owed.delete(message.j);
    if (message.t !== "job") continue;
    const base = PLAYED.exec(message.j)?.[1];
    const job = base === undefined ? undefined : heldout.get(base);
    if (job !== undefined) owed.set(message.j, { job, commitment: message.c });
  }
  const reveals: Reveal[] = [];
  const refused: string[] = [];
  for (const [playedId, { job, commitment }] of owed) {
    if (ruleCommitment(job.rule, saltOf(job.id)) === commitment) reveals.push({ playedId, job });
    else refused.push(playedId);
  }
  return { reveals, refused };
}

import { evidenceForStep, transfersOf } from "../data/jobView";
import { bidders } from "../data/stepView";
import type { JobFile } from "../data/schemas";
import { ROLE_TOOL } from "../office/pits";

/**
 * The front page tells the product through one published job. Everything it prints about that job is read
 * from the job's own record; this module only says which job, and arranges the record for the page.
 */

/** Run-3's job 37: the job the launch film follows. A site without it published leaves the section out. */
export const SHOWCASE = { run: "run-3", job: "t37", number: 37 } as const;

/** Where a run's training job is published, under the run's folder. */
export const jobPath = (number: number, job: string): string => `train/${String(number).padStart(3, "0")}-${job}.json`;

/** The office replays training jobs in order, counted from zero. */
export const officeLink = (run: string, number: number): string => `/${run}/office?job=${Math.max(0, number - 1)}&play`;

export interface StoryStep {
  readonly step: number;
  /** How many minds woke and bid for the step. */
  readonly bidders: number;
  readonly winner: string;
  readonly role: string | null;
  /** What the winner's one tool does, in a few words. */
  readonly does: string | null;
  /** Tinybars the winner paid for the step. */
  readonly paid: number;
  /** A mind's ID, or "house" for the first step. */
  readonly paidTo: string;
  /** A transaction the winner's tool made on Hedera, such as the swap. */
  readonly transaction: string | null;
}

export interface Leg {
  readonly account: string;
  readonly amount: number;
}

export interface JobStory {
  readonly id: string;
  readonly number: number;
  readonly brief: string;
  readonly steps: readonly StoryStep[];
  readonly scoreBp: number;
  /** The checker's closing note, in its own words. */
  readonly finding: string | null;
  /** What each mind earned net, highest first. */
  readonly earned: readonly Leg[];
  /** The one Hedera transfer that settled the job, when the record names exactly one. */
  readonly settlement: string | null;
}

/** A transaction ID a tool reported in its output, if the output is JSON that carries one. */
function transactionIn(output: string): string | null {
  try {
    const parsed: unknown = JSON.parse(output);
    if (typeof parsed !== "object" || parsed === null) return null;
    const value = (parsed as Record<string, unknown>).transaction;
    return typeof value === "string" && value !== "" ? value : null;
  } catch {
    // A tool's output is free text unless it happens to be JSON: no transaction to show.
    return null;
  }
}

export function storyOf(file: JobFile): JobStory {
  const { record } = file;
  const steps = record.steps.map((step): StoryStep => {
    const evidence = evidenceForStep(record.evidence, step.step);
    const role = evidence?.role ?? null;
    return {
      step: step.step,
      bidders: bidders(step.awake, step.bids).length,
      winner: step.winner,
      role,
      does: role === null ? null : (ROLE_TOOL[role] ?? null),
      paid: step.amount,
      paidTo: step.paidTo,
      transaction: evidence === null ? null : transactionIn(evidence.output),
    };
  });
  const settled = transfersOf(record).find((transfer) => transfer.kind === "settlement") ?? null;
  const earned = (settled?.legs ?? []).filter((leg) => leg.amount > 0).sort((a, b) => b.amount - a.amount || (a.account < b.account ? -1 : 1));
  return {
    id: file.job.id,
    number: record.number,
    brief: file.job.brief,
    steps,
    scoreBp: record.verdict.scoreBp,
    finding: record.verdict.notes.at(-1) ?? null,
    earned,
    settlement: settled?.transaction ?? null,
  };
}

/** The mind that made a transaction on Hedera in this job (the trader), or the job's last author. */
export function leadOf(story: JobStory): string | null {
  return story.steps.find((step) => step.transaction !== null)?.winner ?? story.steps.at(-1)?.winner ?? null;
}

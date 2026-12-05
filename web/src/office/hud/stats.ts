import type { MindId, Timeline } from "../timeline/types";

/** Figures for the landing card, and a mind's own record in the run. */

export interface HeadlineStats {
  /** Every mind that lived in the run, founders and newborn. */
  readonly minds: number;
  readonly bankruptcies: number;
  readonly jobs: number;
  /** Tinybars settled to minds over the run: every positive share of a client's reward. */
  readonly paidOut: number;
}

export function headlineStats(timeline: Timeline): HeadlineStats {
  const paidOut = timeline.jobs.reduce((sum, job) => sum + job.payouts.reduce((part, payout) => part + Math.max(0, payout.amount), 0), 0);
  return {
    minds: timeline.minds.length,
    bankruptcies: timeline.minds.filter((mind) => mind.diedInJob !== null).length,
    jobs: timeline.jobs.length,
    paidOut,
  };
}

export interface MindAction {
  readonly jobIndex: number;
  readonly jobId: string;
  readonly step: number;
  /** When the action starts in the replay, for jumping to it. */
  readonly at: number;
  readonly role: string;
  readonly summary: string;
  readonly ok: boolean;
  readonly transaction: string | null;
  readonly memo: boolean;
}

/** Every time the mind won a step and used its tool, in order. */
export function mindActions(timeline: Timeline, mind: MindId): MindAction[] {
  return timeline.jobs.flatMap((job) =>
    job.steps.flatMap((step): MindAction[] => {
      const evidence = step.evidence;
      if (step.winner !== mind || evidence === null) return [];
      const memo = step.final && job.memo !== null && job.memo.author === mind;
      return [
        {
          jobIndex: job.index,
          jobId: job.id,
          step: step.step,
          at: step.phases.act,
          role: evidence.role,
          summary: memo ? `memo: ${job.memo?.decision ?? ""}` : evidence.summary,
          ok: evidence.ok,
          transaction: evidence.transaction,
          memo,
        },
      ];
    }),
  );
}

/** The mind's children, in order of birth. */
export const childrenOf = (timeline: Timeline, mind: MindId): MindId[] => timeline.minds.filter((info) => info.parent === mind).map((info) => info.id);

/** Why and how the mind was born, from the job after which it was. */
export function birthOf(timeline: Timeline, mind: MindId): { readonly jobIndex: number; readonly method: string; readonly reason: string } | null {
  for (const job of timeline.jobs) {
    const birth = job.births.find((born) => born.mind === mind);
    if (birth !== undefined) return { jobIndex: job.index, method: birth.method, reason: birth.reason };
  }
  return null;
}

import { useMemo, useState } from "react";
import { mindsById, momentKey, type Moment } from "../hud/moment";
import type { BoardNow } from "../timeline/now";
import type { JobTimeline, MindId, MindInfo, Timeline } from "../timeline/types";
import { blotterRows, type BlotterRow } from "./blotterRows";
import { leadersAt } from "./chart";
import { bookAt, liveStep, logLines, memoBegun, pipelineAt, settled, settlementRows, wireOf, type Book, type LogLine, type SettleRow, type Stage, type Wire } from "./job";
import { mindRecord, type MindRecord } from "./mind";
import { tapeAt, ticksAt, type TapeRow, type Tick } from "./tapeLines";
import { clockNow, useLanded } from "./useTerminal";

/**
 * Everything the terminal's panes show, worked out when it can change and not otherwise: on a new moment
 * (job, step, part, beat) and when a payment lands. The clock is read once inside each, never subscribed to.
 */

export interface DeskView {
  readonly rows: readonly BlotterRow[];
  readonly tape: readonly TapeRow[];
  readonly ticks: readonly Tick[];
  readonly leaders: readonly MindId[];
}

export function useDeskView(timeline: Timeline, moment: Moment): DeskView {
  const key = momentKey(moment);
  const landed = useLanded(timeline);
  const leaders = useMemo(() => leadersAt(timeline, moment.jobIndex), [timeline, moment.jobIndex]);
  // `key` and `landed` stand for the clock: between two of their changes nothing in these tables can differ.
  return useMemo(() => {
    const t = clockNow();
    return { rows: blotterRows(timeline, t), tape: tapeAt(timeline, t), ticks: ticksAt(timeline, t), leaders };
  }, [timeline, key, landed, leaders]);
}

export interface JobView {
  readonly stages: readonly Stage[];
  readonly log: readonly LogLine[];
  readonly memo: boolean;
  readonly settlement: readonly SettleRow[] | null;
}

export function useJobView(timeline: Timeline, job: JobTimeline, moment: Moment, board: BoardNow): JobView {
  const minds = useMemo(() => mindsById(timeline), [timeline]);
  return useMemo(
    () => ({
      stages: pipelineAt(job, moment, minds),
      log: logLines(job, board),
      memo: memoBegun(job, moment),
      settlement: settled(moment) ? settlementRows(job) : null,
    }),
    [job, moment, minds, board],
  );
}

export interface AuctionView {
  readonly book: Book | null;
  readonly wire: Wire | null;
  /** The step shown, as an index into the job's steps, or null before the first. */
  readonly shown: number | null;
  /** The step picked by hand; null while the panes follow the replay. */
  readonly picked: number | null;
  readonly begun: number;
  readonly pick: (step: number | null) => void;
}

/** The auction and the wire follow the step being played, unless the viewer picks an earlier step of this job. */
export function useAuctionView(timeline: Timeline, job: JobTimeline, moment: Moment, begun: number): AuctionView {
  const minds = useMemo(() => mindsById(timeline), [timeline]);
  const [choice, setChoice] = useState<{ readonly job: number; readonly step: number } | null>(null);
  // A pick lasts for its job, and only while that step has begun (a seek back can undo it).
  const picked = choice !== null && choice.job === job.index && choice.step < begun ? choice.step : null;
  const shown = picked ?? liveStep(job, moment);
  const step = shown === null ? undefined : job.steps[shown];
  const book = useMemo(() => (shown === null ? null : bookAt(job, shown, moment, minds)), [job, shown, moment, minds]);
  const wire = useMemo(() => (step === undefined ? null : wireOf(step, minds)), [step, minds]);
  const pick = (next: number | null): void => setChoice(next === null ? null : { job: job.index, step: next });
  return { book, wire, shown, picked, begun, pick };
}

export interface MindView {
  readonly mind: MindInfo;
  readonly wealth: number | null;
  readonly record: MindRecord;
}

/** The selected mind's page, or null when none is selected (or the id is not one of this run's). */
export function useMindView(timeline: Timeline, selected: MindId | null, moment: Moment, rows: readonly BlotterRow[]): MindView | null {
  const minds = useMemo(() => mindsById(timeline), [timeline]);
  const mind = selected === null ? undefined : minds.get(selected);
  // `rows` is rebuilt exactly when the mind's own record can change, so it stands for the clock here.
  return useMemo(() => {
    if (mind === undefined) return null;
    return { mind, wealth: rows.find((row) => row.id === mind.id)?.wealth ?? null, record: mindRecord(timeline, mind.id, clockNow()) };
  }, [timeline, mind, moment, rows]);
}

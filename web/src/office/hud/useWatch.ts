import { useCallback, useEffect, useRef, useState } from "react";
import { useOffice } from "../store";
import type { Timeline } from "../timeline/types";
import { finishWatching, type Controls } from "./controls";
import type { Moment } from "./moment";
import { moveOn, watching, watchStep, type Watch, type WatchStep } from "./watch";

/** Hands the clock back to the viewer: the director's camera stops with the watch it was started for. */
function stopDirecting(): void {
  const office = useOffice.getState();
  if (office.mode === "director") office.setMode("replay");
}

export interface WatchControls {
  readonly watch: Watch | null;
  readonly start: (jobs: readonly number[], tour: boolean) => void;
  /** Jumps to the tour's next stop, or ends the tour after the last. Does nothing outside a tour. */
  readonly skip: () => void;
  /** The viewer has taken over: the watch ends where the clock is. */
  readonly stop: () => void;
}

/**
 * Runs a watch on the office's clock: each job plays at 1× with the director's camera, the next starts when
 * one ends, and after the last the clock rests and control comes back. Ends early when the viewer moves the
 * clock or the panels close.
 */
export function useWatch(timeline: Timeline, moment: Moment, controls: Controls): WatchControls {
  const [watch, setWatch] = useState<Watch | null>(null);
  const active = useRef(false);
  const atRunEnd = useOffice((state) => state.timeline === timeline && state.t >= timeline.duration);
  const apply = useCallback(
    (step: WatchStep) => {
      if (step.kind === "stay") return;
      if (step.kind === "next") controls.playJob(step.job);
      else finishWatching(timeline, step.job);
      setWatch(step.kind === "next" ? step.watch : null);
    },
    [controls, timeline],
  );
  useEffect(() => {
    if (watch !== null) apply(watchStep(watch, moment.jobIndex, atRunEnd));
  }, [watch, moment.jobIndex, atRunEnd, apply]);
  useEffect(() => {
    active.current = watch !== null;
  }, [watch]);
  useEffect(
    () => () => {
      if (active.current) stopDirecting();
    },
    [],
  );
  const start = useCallback(
    (jobs: readonly number[], tour: boolean) => {
      const next = watching(jobs, tour);
      if (next === null) return;
      controls.playJob(next.jobs[0] ?? 0);
      setWatch(next);
    },
    [controls],
  );
  const skip = useCallback(() => {
    if (watch !== null && watch.tour) apply(moveOn(watch));
  }, [watch, apply]);
  const stop = useCallback(() => {
    if (active.current) stopDirecting();
    setWatch(null);
  }, []);
  return { watch, start, skip, stop };
}

import { useCallback, useEffect } from "react";
import { useOffice } from "../store";
import type { Timeline } from "../timeline/types";
import { finishWatching, type Controls } from "./controls";
import type { Moment } from "./moment";
import { moveOn, watching, watchStep, type Watch, type WatchStep } from "./watch";
import { setWatching, stopDirecting, useWatching } from "./watchStore";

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
 * clock or leaves the office. The watch itself lives in ./watchStore.ts, so whichever look is mounted runs
 * it: mount this hook in one place at a time.
 */
export function useWatch(timeline: Timeline, moment: Moment, controls: Controls): WatchControls {
  const watch = useWatching((state) => (state.run === timeline.run ? state.watch : null));
  const atRunEnd = useOffice((state) => state.timeline === timeline && state.t >= timeline.duration);
  const setWatch = useCallback((next: Watch | null) => setWatching(timeline.run, next), [timeline.run]);
  const apply = useCallback(
    (step: WatchStep) => {
      if (step.kind === "stay") return;
      if (step.kind === "next") controls.playJob(step.job);
      else finishWatching(timeline, step.job);
      setWatch(step.kind === "next" ? step.watch : null);
    },
    [controls, timeline, setWatch],
  );
  useEffect(() => {
    if (watch !== null) apply(watchStep(watch, moment.jobIndex, atRunEnd));
  }, [watch, moment.jobIndex, atRunEnd, apply]);
  const start = useCallback(
    (jobs: readonly number[], tour: boolean) => {
      const next = watching(jobs, tour);
      if (next === null) return;
      controls.playJob(next.jobs[0] ?? 0);
      setWatch(next);
    },
    [controls, setWatch],
  );
  const skip = useCallback(() => {
    if (watch !== null && watch.tour) apply(moveOn(watch));
  }, [watch, apply]);
  const stop = useCallback(() => {
    // Read when called, so a control built before the watch began still ends it.
    const now = useWatching.getState();
    if (now.run !== timeline.run || now.watch === null) return;
    stopDirecting();
    setWatch(null);
  }, [timeline.run, setWatch]);
  return { watch, start, skip, stop };
}

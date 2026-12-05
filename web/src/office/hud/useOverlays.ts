import { useCallback, useEffect, useRef, useState } from "react";
import { useOffice } from "../store";
import type { Timeline } from "../timeline/types";
import { finishWatching, type Controls } from "./controls";
import type { KeyAction } from "./keys";
import type { Moment } from "./moment";
import { introSeen, rememberIntro } from "./useEns";

/**
 * What is open over the floor (the landing card, the full-screen race, hidden panels), the job being watched
 * in director mode, and what each key does given all that.
 */

export interface Overlays {
  readonly landing: boolean;
  readonly raceOpen: boolean;
  readonly hidden: boolean;
  readonly modal: boolean;
  readonly openLanding: () => void;
  readonly setRaceOpen: (open: boolean) => void;
  readonly toggleHidden: () => void;
  readonly watchJob: (job?: number) => void;
  readonly watchRun: () => void;
  readonly explore: () => void;
  /** Wraps a control the viewer uses to move the clock: they have taken over, so no job is being watched. */
  readonly manual: (action: () => void) => () => void;
  readonly onKey: (action: KeyAction) => void;
}

/** Hands the clock back to the viewer: the director's camera stops with the watch it was started for. */
function stopDirecting(): void {
  const office = useOffice.getState();
  if (office.mode === "director") office.setMode("replay");
}

/**
 * The job being watched in director mode. The watch ends when its job is over (the clock rests on the job's
 * last instant), when the viewer moves the clock, or when the panels close.
 */
function useWatchedJob(timeline: Timeline, moment: Moment): (job: number | null) => void {
  const [watched, setWatched] = useState<number | null>(null);
  const watching = useRef(false);
  useEffect(() => {
    if (watched === null || moment.jobIndex !== watched + 1) return;
    finishWatching(timeline, watched);
    setWatched(null);
  }, [timeline, moment.jobIndex, watched]);
  useEffect(() => {
    watching.current = watched !== null;
  }, [watched]);
  useEffect(
    () => () => {
      if (watching.current) stopDirecting();
    },
    [],
  );
  return useCallback((job: number | null) => {
    if (job === null && watching.current) stopDirecting();
    setWatched(job);
  }, []);
}

export function useOverlays(timeline: Timeline, moment: Moment, controls: Controls): Overlays {
  const [landing, setLanding] = useState(() => !introSeen());
  const [raceOpen, setRaceOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const setWatched = useWatchedJob(timeline, moment);
  const dismiss = useCallback(() => {
    rememberIntro();
    setLanding(false);
  }, []);
  const watchJob = useCallback(
    (job?: number) => {
      setWatched(controls.watchJob(job));
      dismiss();
    },
    [controls, dismiss, setWatched],
  );
  const watchRun = useCallback(() => {
    controls.watchRun();
    setWatched(null);
    dismiss();
  }, [controls, dismiss, setWatched]);
  const explore = useCallback(() => {
    controls.explore();
    setWatched(null);
    dismiss();
  }, [controls, dismiss, setWatched]);
  const manual = useCallback(
    (action: () => void) => () => {
      setWatched(null);
      action();
    },
    [setWatched],
  );
  const toggleHidden = useCallback(() => setHidden((value) => !value), []);
  const modal = landing || raceOpen;
  const onKey = useCallback(
    (action: KeyAction) => {
      if (action.kind === "close") {
        if (raceOpen) setRaceOpen(false);
        else if (landing) explore();
        else useOffice.getState().select(null);
        return;
      }
      if (modal) return;
      if (action.kind === "toggle") controls.toggle();
      else if (action.kind === "previous") manual(controls.previous)();
      else if (action.kind === "next") manual(controls.next)();
      else if (action.kind === "speed") controls.speed(action.speed);
      else toggleHidden();
    },
    [controls, explore, landing, manual, modal, raceOpen, toggleHidden],
  );
  return { landing, raceOpen, hidden, modal, openLanding: () => setLanding(true), setRaceOpen, toggleHidden, watchJob, watchRun, explore, manual, onKey };
}

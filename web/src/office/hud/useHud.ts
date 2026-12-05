import { useEffect, useMemo, useSyncExternalStore, type RefObject } from "react";
import { useRun } from "../../context/RunContext";
import type { RunData } from "../../data/loadRun";
import { useOffice } from "../store";
import { compileTimeline } from "../timeline/compile";
import type { BoardNow } from "../timeline/now";
import { stateAt } from "../timeline/stateAt";
import type { JobTimeline, Timeline } from "../timeline/types";
import { keyAction, type KeyAction, type KeyPress } from "./keys";
import { memoProgress, momentAt, momentKey, START, type Moment } from "./moment";

/**
 * How the panels read the office's clock. They select coarse values (the moment: job, step, part, beat) and
 * never `t` itself, so they re-render a few times a second at most; `stateAt` runs once per moment.
 */

const compiled = new WeakMap<RunData, Timeline>();

/** The run's timeline, compiled once per loaded run and shared. */
export function timelineOf(run: RunData): Timeline {
  const known = compiled.get(run);
  if (known !== undefined) return known;
  const timeline = compileTimeline(run);
  compiled.set(run, timeline);
  return timeline;
}

/** Puts the page's run on the office's clock unless the clock already holds it; the timeline once it does. */
export function useRunTimeline(): Timeline | null {
  const { run } = useRun();
  const stored = useOffice((state) => state.timeline);
  useEffect(() => {
    const current = useOffice.getState().timeline;
    if (current === null || current.run !== run.name) useOffice.getState().load(timelineOf(run));
  }, [run]);
  return stored !== null && stored.run === run.name ? stored : null;
}

/** The moment at the clock, as a value that changes only when the job, step, part or beat does. */
export function useMoment(timeline: Timeline): Moment {
  const key = useOffice((state) => (state.timeline === timeline ? momentKey(momentAt(timeline, state.t)) : ""));
  return useMemo(() => (key === "" ? START : momentAt(timeline, useOffice.getState().t)), [timeline, key]);
}

/** The board as `stateAt` draws it, once per moment. */
export function useBoard(timeline: Timeline, moment: Moment): BoardNow {
  const key = momentKey(moment);
  return useMemo(() => {
    const t = useOffice.getState().t;
    return stateAt(timeline, t).board;
    // The board is the same everywhere inside one moment, so the key is all it depends on.
  }, [timeline, key]);
}

/** How many characters of the job's memo are typed: one small leaf re-renders per character. */
export function useTypedLength(job: JobTimeline, length: number, instant: boolean): number {
  return useOffice((state) => (instant && memoProgress(job, state.t) > 0 ? length : Math.round(memoProgress(job, state.t) * length)));
}

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const hasMatchMedia = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function";

function subscribeMotion(callback: () => void): () => void {
  if (!hasMatchMedia()) return () => undefined;
  const list = window.matchMedia(MOTION_QUERY);
  list.addEventListener("change", callback);
  return () => list.removeEventListener("change", callback);
}

/** True when the viewer asked for less motion: the memo appears whole and nothing slides. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => hasMatchMedia() && window.matchMedia(MOTION_QUERY).matches,
    () => false,
  );
}

/** Focuses an overlay's element while it is open, then gives focus back to where it was. */
export function useFocusWhileOpen(target: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const previous = document.activeElement;
    target.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [target]);
}

function isEditable(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  return element.isContentEditable || element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
}

/**
 * Runs a keyboard while mounted: `map` says what a key press means (null leaves it to the browser) and
 * `handle` does it. `map` must be stable, so pass a module-level function.
 */
export function useKeyPresses<Action>(map: (press: KeyPress) => Action | null, handle: (action: Action) => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // Holding an arrow walks through the jobs; holding Space must not flicker play and pause.
      if (event.defaultPrevented || (event.repeat && event.key === " ")) return;
      const target = event.target instanceof Element ? event.target : null;
      const action = map({
        key: event.key,
        tag: target?.tagName.toLowerCase() ?? "",
        editable: isEditable(target),
        modified: event.ctrlKey || event.metaKey || event.altKey,
      });
      if (action === null) return;
      event.preventDefault();
      handle(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [map, handle]);
}

/** Runs the office's keyboard while mounted (./keys.ts). */
export function useHudKeys(handle: (action: KeyAction) => void): void {
  useKeyPresses(keyAction, handle);
}

import { useEffect, useRef, type RefObject } from "react";
import { useOffice } from "../store";
import type { Seconds, Timeline } from "../timeline/types";
import { landedAt } from "./blotterRows";
import { shareAt } from "./chart";
import { stamp } from "./format";

/**
 * How the terminal reads the office's clock. Tables re-render on the moment (hud/useHud.ts) and when a
 * payment lands (`useLanded`); only the clock's digits and the chart's cursor follow every frame, and they
 * are written straight into the page without a render.
 */

/** How many of the current job's payments have landed: changes exactly when some mind's wealth does. */
export function useLanded(timeline: Timeline): number {
  return useOffice((state) => (state.timeline === timeline ? landedAt(timeline, state.t) : 0));
}

/** The instant on the clock, read once per render: for panels that already re-render when they must. */
export const clockNow = (): Seconds => useOffice.getState().t;

/** Keeps an element's text on the replay clock as mm:ss. */
export function useClockText(): RefObject<HTMLSpanElement | null> {
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (t: Seconds): void => {
      const text = stamp(t);
      if (element.current !== null && element.current.textContent !== text) element.current.textContent = text;
    };
    paint(useOffice.getState().t);
    return useOffice.subscribe((state) => paint(state.t));
  }, []);
  return element;
}

/** Keeps `--p` on an element at the cursor's place along the run, 0 to 1 (./chart.ts `shareAt`). */
export function useCursor(timeline: Timeline): RefObject<HTMLDivElement | null> {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const paint = (t: Seconds): void => element.current?.style.setProperty("--p", shareAt(timeline, t).toFixed(5));
    paint(useOffice.getState().t);
    return useOffice.subscribe((state) => paint(state.t));
  }, [timeline]);
  return element;
}

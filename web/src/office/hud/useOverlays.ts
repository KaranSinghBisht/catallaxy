import { useCallback, useMemo, useState } from "react";
import { floorOptions, linksToMoment } from "../scene/options";
import { useOffice } from "../store";
import { pickHighlights } from "../timeline/highlights";
import { tourOf, type TourStop } from "../timeline/tour";
import type { Timeline } from "../timeline/types";
import { useOfficeView } from "../useOfficeView";
import type { Controls } from "./controls";
import type { KeyAction } from "./keys";
import type { Moment } from "./moment";
import { introSeen, rememberIntro } from "./useEns";
import { useWatch, type WatchControls } from "./useWatch";

/**
 * What is open over the floor (the landing card, the full-screen race), the clean view and the captions,
 * the job or tour being watched, and what each key does given all that.
 */

export interface TourNow {
  readonly stop: TourStop;
  /** 1-based, for "Tour 2 of 3". */
  readonly number: number;
  readonly count: number;
}

export interface Overlays {
  readonly landing: boolean;
  readonly raceOpen: boolean;
  readonly hidden: boolean;
  readonly captions: boolean;
  readonly modal: boolean;
  readonly stops: readonly TourStop[];
  readonly tour: TourNow | null;
  readonly openLanding: () => void;
  readonly setRaceOpen: (open: boolean) => void;
  readonly toggleHidden: () => void;
  readonly toggleCaptions: () => void;
  readonly watchJob: (job?: number) => void;
  readonly takeTour: () => void;
  readonly watchRun: () => void;
  readonly explore: () => void;
  readonly skip: () => void;
  /** Wraps a control the viewer uses to move the clock: they have taken over, so the watch or tour ends. */
  readonly manual: (action: () => void) => () => void;
  readonly onKey: (action: KeyAction) => void;
}

export function tourNow(stops: readonly TourStop[], watch: WatchControls["watch"]): TourNow | null {
  if (watch === null || !watch.tour) return null;
  const stop = stops.find((candidate) => candidate.job === watch.jobs[watch.at]);
  return stop === undefined ? null : { stop, number: watch.at + 1, count: watch.jobs.length };
}

/** Whether the address points at a moment of the replay; the landing card then stays shut and unremembered. */
const opensOnMoment = (): boolean => typeof window !== "undefined" && linksToMoment(floorOptions(window.location.hash, window.location.search));

/** The ways in from the landing card; each closes it for good. */
function useWaysIn(timeline: Timeline, stops: readonly TourStop[], controls: Controls, watch: WatchControls) {
  const [landing, setLanding] = useState(() => !introSeen() && !opensOnMoment());
  const { start, stop } = watch;
  const dismiss = useCallback(() => {
    rememberIntro();
    setLanding(false);
  }, []);
  return {
    landing,
    openLanding: useCallback(() => setLanding(true), []),
    dismiss,
    watchJob: useCallback(
      (job?: number) => {
        start([job ?? pickHighlights(timeline).showcase ?? 0], false);
        dismiss();
      },
      [timeline, start, dismiss],
    ),
    takeTour: useCallback(() => {
      start(
        stops.map((candidate) => candidate.job),
        true,
      );
      dismiss();
    }, [stops, start, dismiss]),
    watchRun: useCallback(() => {
      stop();
      controls.watchRun();
      dismiss();
    }, [controls, stop, dismiss]),
    explore: useCallback(() => {
      stop();
      controls.explore();
      dismiss();
    }, [controls, stop, dismiss]),
  };
}

export function useOverlays(timeline: Timeline, moment: Moment, controls: Controls): Overlays {
  const stops = useMemo(() => tourOf(timeline), [timeline]);
  const watch = useWatch(timeline, moment, controls);
  const ways = useWaysIn(timeline, stops, controls, watch);
  const [raceOpen, setRaceOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [captions, setCaptions] = useState(true);
  const { cycle: cycleView } = useOfficeView();
  const { stop, skip } = watch;
  const manual = useCallback(
    (action: () => void) => () => {
      stop();
      action();
    },
    [stop],
  );
  const toggleHidden = useCallback(() => setHidden((value) => !value), []);
  const toggleCaptions = useCallback(() => setCaptions((value) => !value), []);
  const modal = ways.landing || raceOpen;
  const close = useCallback(() => {
    if (raceOpen) setRaceOpen(false);
    else if (ways.landing) ways.explore();
    else useOffice.getState().select(null);
  }, [raceOpen, ways]);
  const onKey = useCallback(
    (action: KeyAction) => {
      if (action.kind === "close") return close();
      // The landing card offers the looks too, so V works over it.
      if (action.kind === "view") return cycleView();
      if (modal) return;
      if (action.kind === "toggle") controls.toggle();
      else if (action.kind === "previous") manual(controls.previous)();
      else if (action.kind === "next") manual(controls.next)();
      else if (action.kind === "speed") controls.speed(action.speed);
      else if (action.kind === "captions") toggleCaptions();
      else if (action.kind === "skip") skip();
      else toggleHidden();
    },
    [close, controls, cycleView, manual, modal, skip, toggleCaptions, toggleHidden],
  );
  const { landing, openLanding, watchJob, takeTour, watchRun, explore } = ways;
  const tour = tourNow(stops, watch.watch);
  return {
    landing,
    raceOpen,
    hidden,
    captions,
    modal,
    stops,
    tour,
    openLanding,
    setRaceOpen,
    toggleHidden,
    toggleCaptions,
    watchJob,
    takeTour,
    watchRun,
    explore,
    skip,
    manual,
    onKey,
  };
}

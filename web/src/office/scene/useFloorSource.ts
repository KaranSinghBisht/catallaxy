import { useEffect, useMemo, useState } from "react";
import { useRun } from "../../context/RunContext";
import { useOffice } from "../store";
import { compileTimeline } from "../timeline/compile";
import type { Timeline } from "../timeline/types";
import { floorOptions, type FloorOptions } from "./options";
import { emptySource, fixtureSource, timelineSource, type FloorSource } from "./source";

/**
 * What the floor draws: the page's run, compiled once into a timeline and put in the office's store (unless
 * the store already holds this run's timeline), or the fixture when the address asks for it. The address's
 * options are read again whenever its hash changes.
 */

export interface Floor {
  readonly source: FloorSource;
  readonly options: FloorOptions;
  /** Why the run could not be shown, in words for the viewer; null when it can. */
  readonly error: string | null;
}

const readOptions = (): FloorOptions => floorOptions(window.location.hash, window.location.search);

/** The address's options, read again on every change of its hash. */
function useOptions(): FloorOptions {
  const [options, setOptions] = useState(readOptions);
  useEffect(() => {
    const reread = () => setOptions(readOptions());
    window.addEventListener("hashchange", reread);
    return () => window.removeEventListener("hashchange", reread);
  }, []);
  return options;
}

/** Applies the address's job, moment, play and director options once the run is loaded, and on each change. */
function useOpening(timeline: Timeline | null, options: FloorOptions): void {
  useEffect(() => {
    if (timeline === null) return;
    const office = useOffice.getState();
    if (options.job !== null && options.job < timeline.jobs.length) office.jumpToJob(options.job);
    if (options.at !== null) office.seek(options.at);
    if (options.director) office.setMode("director");
    if (options.play) office.play();
  }, [timeline, options]);
}

export function useFloorSource(): Floor {
  const { run } = useRun();
  const options = useOptions();
  const timeline = useOffice((state) => (state.timeline?.run === run.name ? state.timeline : null));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (options.fixture || timeline !== null) return;
    try {
      useOffice.getState().load(compileTimeline(run));
      setError(null);
    } catch {
      // The files themselves are already listed on the run's pages; the floor only says it can't play them.
      setError("This run's files could not be turned into a replay, so the floor is empty.");
    }
  }, [run, timeline, options.fixture]);
  useOpening(options.fixture ? null : timeline, options);

  const source = useMemo(() => {
    if (options.fixture) return fixtureSource();
    return timeline === null ? emptySource() : timelineSource(timeline);
  }, [options.fixture, timeline]);
  return { source, options, error };
}

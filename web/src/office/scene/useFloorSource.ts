import { useEffect, useMemo, useState } from "react";
import { useRun } from "../../context/RunContext";
import { useOffice } from "../store";
import { compileTimeline } from "../timeline/compile";
import { useAddressOptions } from "../useOpening";
import type { FloorOptions } from "./options";
import { emptySource, fixtureSource, timelineSource, type FloorSource } from "./source";

/**
 * What the floor draws: the page's run, compiled once into a timeline and put in the office's store (unless
 * the store already holds this run's timeline), or the fixture when the address asks for it. The address's
 * options are read again whenever its hash changes; the office page applies the ones that move the clock
 * (../useOpening.ts), so the floor can mount at any moment of a replay without disturbing it.
 */

export interface Floor {
  readonly source: FloorSource;
  readonly options: FloorOptions;
  /** Why the run could not be shown, in words for the viewer; null when it can. */
  readonly error: string | null;
}

export function useFloorSource(): Floor {
  const { run } = useRun();
  const options = useAddressOptions();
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

  const source = useMemo(() => {
    if (options.fixture) return fixtureSource();
    return timeline === null ? emptySource() : timelineSource(timeline);
  }, [options.fixture, timeline]);
  return { source, options, error };
}

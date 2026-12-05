import { useEffect, useState } from "react";
import { floorOptions, type FloorOptions } from "./scene/options";
import { useOffice } from "./store";
import type { Timeline } from "./timeline/types";

/**
 * The address's options (scene/options.ts) and what they do to the clock when the office opens. This is
 * the office page's own work, not a look's: a look that mounts later (after the viewer switches) must find
 * the clock where it is, not be sent back to the job the address named.
 */

const readOptions = (): FloorOptions => floorOptions(window.location.hash, window.location.search);

/** The address's options, read again on every change of its hash. */
export function useAddressOptions(): FloorOptions {
  const [options, setOptions] = useState(readOptions);
  useEffect(() => {
    const reread = () => setOptions(readOptions());
    window.addEventListener("hashchange", reread);
    return () => window.removeEventListener("hashchange", reread);
  }, []);
  return options;
}

/** Applies the address's job, moment, play and director options once the run is loaded, and on each change of them. */
export function useOpening(timeline: Timeline | null, options: FloorOptions): void {
  useEffect(() => {
    if (timeline === null) return;
    const office = useOffice.getState();
    if (options.job !== null && options.job < timeline.jobs.length) office.jumpToJob(options.job);
    if (options.at !== null) office.seek(options.at);
    if (options.director) office.setMode("director");
    if (options.play) office.play();
  }, [timeline, options]);
}

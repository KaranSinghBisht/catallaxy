import { create } from "zustand";
import { useOffice } from "../store";
import type { Watch } from "./watch";

/**
 * The job or tour being watched (./watch.ts), kept beside the clock rather than inside the panels: the
 * viewer can switch the office's look in the middle of a tour, which unmounts one set of panels and mounts
 * another, and the tour has to go on. A watch belongs to one run and is ignored under any other.
 */

interface WatchStore {
  readonly run: string | null;
  readonly watch: Watch | null;
}

export const useWatching = create<WatchStore>(() => ({ run: null, watch: null }));

export const setWatching = (run: string, watch: Watch | null): void => useWatching.setState({ run, watch });

/** Hands the clock back to the viewer: the director's camera stops with the watch it was started for. */
export function stopDirecting(): void {
  const office = useOffice.getState();
  if (office.mode === "director") office.setMode("replay");
}

/** Leaving the office ends whatever was being watched, as closing the panels used to. */
export function endWatching(): void {
  const { watch } = useWatching.getState();
  useWatching.setState({ run: null, watch: null });
  if (watch !== null) stopDirecting();
}

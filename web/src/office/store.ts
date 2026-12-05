import { create } from "zustand";
import type { MindId, Seconds, Timeline } from "./timeline/types";

/**
 * The office's replay clock and selection. The scene calls `advance` once per frame; everything else reads
 * `t` and draws `stateAt(timeline, t)`. Panels should select coarse values (the job, the step) rather than
 * `t` itself, so they re-render only when those change.
 */

export const SPEEDS = [0.5, 1, 2, 4, 8, 16] as const;
export type Speed = (typeof SPEEDS)[number];

/** replay: the viewer drives. director: the scripted tour for the video. live: following Hedera's topics. */
export type OfficeMode = "replay" | "director" | "live";

export interface OfficeStore {
  readonly timeline: Timeline | null;
  readonly t: Seconds;
  readonly playing: boolean;
  readonly speed: Speed;
  readonly selected: MindId | null;
  readonly mode: OfficeMode;
  load(timeline: Timeline): void;
  play(): void;
  pause(): void;
  toggle(): void;
  seek(t: Seconds): void;
  jumpToJob(index: number): void;
  setSpeed(speed: Speed): void;
  select(mind: MindId | null): void;
  setMode(mode: OfficeMode): void;
  /** Moves the clock on by `dt` real seconds times the speed, while playing; stops at the end. */
  advance(dt: number): void;
}

const clamp = (t: number, timeline: Timeline | null): Seconds =>
  timeline === null ? 0 : Math.min(Math.max(t, 0), timeline.duration);

export const useOffice = create<OfficeStore>((set, get) => ({
  timeline: null,
  t: 0,
  playing: false,
  speed: 1,
  selected: null,
  mode: "replay",
  load: (timeline) => set({ timeline, t: 0, playing: false, selected: null }),
  play: () => {
    const { timeline, t } = get();
    // Playing again from the very end starts over.
    if (timeline !== null && t >= timeline.duration) set({ t: 0 });
    set({ playing: timeline !== null });
  },
  pause: () => set({ playing: false }),
  toggle: () => (get().playing ? get().pause() : get().play()),
  seek: (t) => set({ t: clamp(t, get().timeline) }),
  jumpToJob: (index) => {
    const job = get().timeline?.jobs[index];
    if (job !== undefined) set({ t: job.phases.brief });
  },
  setSpeed: (speed) => set({ speed }),
  select: (selected) => set({ selected }),
  setMode: (mode) => set({ mode }),
  advance: (dt) => {
    const { timeline, playing, speed, t } = get();
    if (!playing || timeline === null || !(dt > 0)) return;
    const next = clamp(t + dt * speed, timeline);
    set(next >= timeline.duration ? { t: next, playing: false } : { t: next });
  },
}));

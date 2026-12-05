import { useEffect } from "react";
import { create } from "zustand";
import { useOffice } from "../store";
import { eventsBetween, type SoundEvent } from "./events";
import { play, unlockAudio } from "./synth";
import "./sound.css";

/** Off until the viewer turns it on: a page should not make noise by itself. */
const useSound = create<{ readonly on: boolean; readonly toggle: () => void }>((set, get) => ({
  on: false,
  toggle: () => set({ on: !get().on }),
}));

/** More replay time than this in one frame is a seek or a stall, not playback, and stays silent. */
const MAX_FRAME_JUMP = 2;
/** At high speed many payments land in one frame; a few of each kind are enough to hear. */
const MAX_PER_KIND = 3;

function thin(events: readonly SoundEvent[]): SoundEvent[] {
  const count = new Map<SoundEvent["kind"], number>();
  return events.filter((event) => {
    const seen = count.get(event.kind) ?? 0;
    count.set(event.kind, seen + 1);
    return seen < MAX_PER_KIND;
  });
}

/** Plays the floor's events as the replay moves forward, while sound is on. */
function useOfficeSound(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    return useOffice.subscribe((now, before) => {
      const ctx = unlockAudio();
      if (ctx === null || !now.playing || now.timeline === null || now.timeline !== before.timeline) return;
      const jump = now.t - before.t;
      if (jump <= 0 || jump > MAX_FRAME_JUMP) return;
      const events = thin(eventsBetween(now.timeline, before.t, now.t));
      // Spread a frame's sounds over the time they took on the floor, scaled to real time.
      for (const event of events) play(ctx, event, Math.max(0, (event.at - before.t) / now.speed));
    });
  }, [on]);
}

export function SoundToggle() {
  const { on, toggle } = useSound();
  useOfficeSound(on);
  const flip = (): void => {
    if (!on) unlockAudio();
    toggle();
  };
  return (
    <button type="button" className="office-sound-toggle" aria-pressed={on} onClick={flip} title={on ? "Mute the office" : "Hear the office"}>
      {on ? "Sound on" : "Sound off"}
    </button>
  );
}

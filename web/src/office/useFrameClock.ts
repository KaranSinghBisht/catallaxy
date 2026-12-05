import { useEffect } from "react";
import { startFrameClock } from "./clock";
import { useOffice } from "./store";

/**
 * Moves the replay clock from the browser's frames for as long as the office is open and no 3D canvas is
 * moving it: in the terminal, and on the floor while its scene is still loading or could not start. When the
 * canvas mounts it takes over and this stands down (./clock.ts), so `advance` is called once per frame.
 */
export function useFrameClock(): void {
  useEffect(() => startFrameClock((dt) => useOffice.getState().advance(dt)), []);
}

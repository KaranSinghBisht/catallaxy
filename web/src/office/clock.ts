/**
 * Who moves the replay clock. On the floor the 3D canvas does, once for every frame it draws
 * (scene/FloorDriver.tsx). A look without a canvas uses the frame clock below. Only one of them may move
 * the clock at a time, or the replay would run at twice its speed: so the frame clock stands down while a
 * canvas says it is driving, and of two frame clocks only the first moves anything.
 */

/** The longest frame the clock accepts, in seconds: a stalled tab must not leap the replay forward. */
export const MAX_FRAME = 0.1;

/** A frame's length as the clock takes it: never negative, never more than MAX_FRAME. */
export const frameSeconds = (delta: number): number => Math.min(Math.max(delta, 0), MAX_FRAME);

let canvases = 0;

/** A canvas says it drives the clock from now on. Returns its release, which counts once however often it is called. */
export function claimCanvas(): () => void {
  canvases += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    canvases -= 1;
  };
}

export const canvasDriving = (): boolean => canvases > 0;

/** Where frames come from: the browser's requestAnimationFrame, or a test's own. Times are milliseconds. */
export interface FrameHost {
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

const browserFrames: FrameHost = {
  request: (callback) => window.requestAnimationFrame(callback),
  cancel: (handle) => window.cancelAnimationFrame(handle),
};

let owner: symbol | null = null;

/**
 * Calls `advance` with each frame's length in seconds, while no canvas is driving and no other frame clock
 * got there first. Returns its stop. The time a clock spends standing down is not made up afterwards.
 */
export function startFrameClock(advance: (dt: number) => void, host: FrameHost = browserFrames): () => void {
  const self = Symbol("frame clock");
  let last: number | null = null;
  let running = true;
  let handle = 0;
  const frame = (now: number): void => {
    if (!running) return;
    const delta = last === null ? 0 : (now - last) / 1000;
    last = now;
    if (owner === null) owner = self;
    if (owner === self && !canvasDriving()) advance(frameSeconds(delta));
    handle = host.request(frame);
  };
  handle = host.request(frame);
  return () => {
    running = false;
    host.cancel(handle);
    if (owner === self) owner = null;
  };
}

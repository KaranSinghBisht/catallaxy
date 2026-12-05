import { describe, expect, it } from "vitest";
import { canvasDriving, claimCanvas, frameSeconds, MAX_FRAME, startFrameClock, type FrameHost } from "./clock";

/** Frames on demand: `step(ms)` moves time on and runs every callback waiting for the next frame. */
function fakeFrames() {
  let now = 0;
  let next = 1;
  const waiting = new Map<number, (now: number) => void>();
  const host: FrameHost = {
    request: (callback) => {
      waiting.set(next, callback);
      return next++;
    },
    cancel: (handle) => void waiting.delete(handle),
  };
  const step = (ms: number): void => {
    now += ms;
    const due = [...waiting.values()];
    waiting.clear();
    for (const callback of due) callback(now);
  };
  return { host, step, waiting };
}

/** A clock that adds up what it is given, as the store's `advance` does at 1×. */
function counter() {
  const calls: number[] = [];
  return { calls, advance: (dt: number) => void calls.push(dt), total: () => calls.reduce((sum, dt) => sum + dt, 0) };
}

describe("a frame's length", () => {
  it("is clamped to 0–0.1 s, as the floor's canvas clamps it", () => {
    expect(frameSeconds(0.016)).toBe(0.016);
    expect(frameSeconds(-1)).toBe(0);
    expect(frameSeconds(5)).toBe(MAX_FRAME);
  });
});

describe("the frame clock", () => {
  it("advances once per frame by the frame's length, and a stall counts as a tenth of a second", () => {
    const frames = fakeFrames();
    const clock = counter();
    const stop = startFrameClock(clock.advance, frames.host);
    frames.step(16);
    frames.step(16);
    frames.step(16);
    expect(clock.calls).toEqual([0, 0.016, 0.016]);
    frames.step(4_000);
    expect(clock.calls.at(-1)).toBe(MAX_FRAME);
    stop();
  });

  it("stands down while a canvas is driving, and does not make up the time afterwards", () => {
    const frames = fakeFrames();
    const clock = counter();
    const stop = startFrameClock(clock.advance, frames.host);
    frames.step(16);
    frames.step(16);
    const release = claimCanvas();
    expect(canvasDriving()).toBe(true);
    for (let frame = 0; frame < 10; frame += 1) frames.step(16);
    expect(clock.calls).toHaveLength(2);
    release();
    release();
    expect(canvasDriving()).toBe(false);
    frames.step(16);
    expect(clock.calls).toEqual([0, 0.016, 0.016]);
    stop();
  });

  it("never runs two at once: a second frame clock moves nothing until the first stops", () => {
    const frames = fakeFrames();
    const first = counter();
    const second = counter();
    const stopFirst = startFrameClock(first.advance, frames.host);
    const stopSecond = startFrameClock(second.advance, frames.host);
    for (let frame = 0; frame < 5; frame += 1) frames.step(20);
    expect(first.total()).toBeCloseTo(0.08);
    expect(second.calls).toEqual([]);
    stopFirst();
    frames.step(20);
    frames.step(20);
    expect(first.total()).toBeCloseTo(0.08);
    expect(second.calls).toEqual([0.02, 0.02]);
    stopSecond();
  });

  it("with a canvas and two frame clocks, the replay still moves at one speed: the canvas's", () => {
    const frames = fakeFrames();
    const moved = counter();
    const release = claimCanvas();
    const stops = [startFrameClock(moved.advance, frames.host), startFrameClock(moved.advance, frames.host)];
    for (let frame = 0; frame < 60; frame += 1) {
      frames.step(16);
      if (canvasDriving()) moved.advance(frameSeconds(0.016));
    }
    expect(moved.total()).toBeCloseTo(60 * 0.016);
    for (const stop of stops) stop();
    release();
  });

  it("moves the clock while the floor's scene loads, hands over to its canvas, and takes it back if the canvas goes", () => {
    const frames = fakeFrames();
    const page = counter();
    const canvas = counter();
    let release: (() => void) | null = null;
    const stop = startFrameClock(page.advance, frames.host);
    const frame = (): void => {
      frames.step(16);
      if (release !== null) canvas.advance(frameSeconds(0.016));
    };
    // Loading: no canvas yet, so the page's clock is the only driver.
    for (let n = 0; n < 5; n += 1) frame();
    expect(page.calls).toHaveLength(5);
    // The canvas mounts and drives; the page's clock moves nothing.
    release = claimCanvas();
    for (let n = 0; n < 5; n += 1) frame();
    expect(page.calls).toHaveLength(5);
    expect(canvas.calls).toHaveLength(5);
    // The canvas is lost (WebGL failed, or the viewer switched to the terminal): the page's clock again.
    release();
    release = null;
    for (let n = 0; n < 5; n += 1) frame();
    expect(page.calls).toHaveLength(10);
    expect(canvas.calls).toHaveLength(5);
    // One advance for every frame, whoever made it.
    expect(page.calls.length + canvas.calls.length).toBe(15);
    stop();
  });

  it("asks for no more frames once stopped", () => {
    const frames = fakeFrames();
    const clock = counter();
    const stop = startFrameClock(clock.advance, frames.host);
    frames.step(16);
    stop();
    expect(frames.waiting.size).toBe(0);
    frames.step(16);
    expect(clock.calls).toEqual([0]);
  });
});

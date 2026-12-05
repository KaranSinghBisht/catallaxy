import { beforeEach, describe, expect, it } from "vitest";
import { clearRect, LEAST_CLEAR, NO_INSETS, safeView, useSafeArea } from "./safeArea";

const office = { width: 1600, height: 900 };

describe("safeView", () => {
  it("is the whole canvas when the panels cover nothing", () => {
    expect(safeView(office, NO_INSETS)).toEqual({ aspect: 1600 / 900, fullWidth: 1600, fullHeight: 900, offsetX: 0, offsetY: 0, width: 1600, height: 900 });
  });

  it("puts the camera's frustum on the rectangle the panels leave clear", () => {
    const view = safeView(office, { top: 60, right: 340, bottom: 80, left: 320 });
    expect(view).toEqual({ aspect: 940 / 760, fullWidth: 940, fullHeight: 760, offsetX: -320, offsetY: -60, width: 1600, height: 900 });
    // The frustum spans [0, fullWidth] of the virtual view, which the canvas shows from offsetX: so it starts
    // 320 px in and ends 340 px short of the right edge.
    expect(-view.offsetX).toBe(320);
    expect(view.width + view.offsetX - view.fullWidth).toBe(340);
  });

  it("never lets the panels claim more than the clear share allows, and shrinks both sides alike", () => {
    const clear = clearRect({ width: 800, height: 600 }, { top: 0, right: 400, bottom: 0, left: 200 });
    expect(clear.width).toBeCloseTo(800 * LEAST_CLEAR);
    expect(clear.x).toBeCloseTo((200 * 800 * (1 - LEAST_CLEAR)) / 600);
    expect(clear.height).toBe(600);
  });

  it("treats a missing or negative inset as none, and survives an empty canvas", () => {
    expect(clearRect(office, { top: -5, right: Number.NaN, bottom: 0, left: 0 })).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
    const empty = safeView({ width: 0, height: 0 }, { top: 10, right: 10, bottom: 10, left: 10 });
    expect(Number.isFinite(empty.aspect)).toBe(true);
    expect(empty.aspect).toBeGreaterThan(0);
  });
});

describe("useSafeArea", () => {
  beforeEach(() => useSafeArea.setState({ insets: NO_INSETS }));

  it("keeps the same object when the insets have not changed, so the floor does not re-frame", () => {
    useSafeArea.getState().setInsets({ top: 60, right: 340, bottom: 80, left: 320 });
    const first = useSafeArea.getState().insets;
    useSafeArea.getState().setInsets({ top: 60, right: 340, bottom: 80, left: 320 });
    expect(useSafeArea.getState().insets).toBe(first);
    useSafeArea.getState().setInsets({ top: 60, right: 0, bottom: 80, left: 320 });
    expect(useSafeArea.getState().insets).not.toBe(first);
  });
});

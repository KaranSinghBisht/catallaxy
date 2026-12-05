import { create } from "zustand";

/**
 * The part of the office the panels leave clear. The panels report how much of each edge they cover; the
 * floor composes every camera shot for the rectangle that is left and lets the room bleed under the panels,
 * so nothing a shot is about (the board, the acting mind, the client) ends up behind one.
 *
 * `safeView` is the arithmetic for a three.js camera: give the camera the clear rectangle's aspect, then
 * `setViewOffset(fullWidth, fullHeight, offsetX, offsetY, width, height)`. The camera's own frustum then
 * lands exactly on the clear rectangle, and the canvas shows what lies beyond it on every side.
 */

/** CSS pixels of the office covered along each edge. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The clear rectangle is never smaller than this share of the office, however much the panels claim. */
export const LEAST_CLEAR = 0.45;

export interface SafeView {
  /** The clear rectangle's width over its height: the aspect to compose shots for. */
  readonly aspect: number;
  readonly fullWidth: number;
  readonly fullHeight: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
}

const whole = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);

/** Scales a pair of opposite insets down together when they would leave less than the least clear share. */
function fit(near: number, far: number, extent: number): readonly [number, number] {
  const claimed = whole(near) + whole(far);
  const most = extent * (1 - LEAST_CLEAR);
  if (claimed <= most || claimed === 0) return [whole(near), whole(far)];
  return [(whole(near) * most) / claimed, (whole(far) * most) / claimed];
}

/** The clear rectangle inside an office of this size, in CSS pixels from its top-left corner. */
export function clearRect(size: { readonly width: number; readonly height: number }, insets: Insets): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const [left, right] = fit(insets.left, insets.right, size.width);
  const [top, bottom] = fit(insets.top, insets.bottom, size.height);
  return { x: left, y: top, width: Math.max(size.width - left - right, 1), height: Math.max(size.height - top - bottom, 1) };
}

/** What to give the camera so its frustum fills the clear rectangle of a canvas of this size. */
export function safeView(size: { readonly width: number; readonly height: number }, insets: Insets): SafeView {
  const clear = clearRect(size, insets);
  return { aspect: clear.width / clear.height, fullWidth: clear.width, fullHeight: clear.height, offsetX: 0 - clear.x, offsetY: 0 - clear.y, width: size.width, height: size.height };
}

export interface SafeAreaStore {
  readonly insets: Insets;
  /** Called by the panels whenever what they cover changes (a column collapses, the clean view, a resize). */
  setInsets(insets: Insets): void;
}

const same = (a: Insets, b: Insets): boolean => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

export const useSafeArea = create<SafeAreaStore>((set, get) => ({
  insets: NO_INSETS,
  setInsets: (insets) => {
    if (!same(get().insets, insets)) set({ insets });
  },
}));

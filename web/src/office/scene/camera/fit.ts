import type { Vec3 } from "../layout";

/**
 * Fitting a subject into part of the frame. The HUD covers a bar at the top and bottom and a panel at each
 * side, so a shot fits its subject into the rectangle left free, given in normalised device coordinates
 * (−1..1 across and up the frame), moving the orbit's target sideways as well as the camera back so the
 * subject sits in that rectangle's middle. Pure: angles follow camera-controls (azimuth about the vertical
 * from +z towards +x, polar down from overhead).
 */

export interface Rect {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** The HUD's bars and panels, in CSS pixels. */
export const HUD = { top: 56, bottom: 72, side: 320 } as const;
/** A little air between the HUD and the subject, in CSS pixels. */
const AIR = 12;

/** The frame between the HUD's top and bottom bars, `width` (0..1) of the frame wide: for the whole room. */
export function barsRect(viewport: Viewport, width = 0.9): Rect {
  const h = Math.max(viewport.height, 200);
  return { left: -width, right: width, bottom: -1 + (2 * (HUD.bottom + AIR)) / h, top: 1 - (2 * (HUD.top + AIR)) / h };
}

/** The frame left free by all of the HUD, for close shots; never narrower than `least` (0..1) of the frame. */
export function middleRect(viewport: Viewport, least = 0.4): Rect {
  const bars = barsRect(viewport);
  const w = Math.max(viewport.width, 200);
  const half = Math.max(least, 1 - (2 * (HUD.side + AIR)) / w);
  return { ...bars, left: -half, right: half };
}

export interface Basis {
  readonly forward: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function basis(azimuth: number, polar: number): Basis {
  const back: Vec3 = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  const forward: Vec3 = [-back[0], -back[1], -back[2]];
  const flat = Math.hypot(forward[0], forward[2]) || 1;
  const right: Vec3 = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Vec3 = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  return { forward, right, up };
}

interface Projected {
  readonly across: number;
  readonly rise: number;
  readonly depth: number;
  readonly rect: Rect;
}

/** The sideways shift that puts every point inside its rectangle (scaled by depth) at distance d, or null. */
function window1d(points: readonly Projected[], key: "across" | "rise", tan: number, d: number): number | null {
  let least = -Infinity;
  let most = Infinity;
  for (const p of points) {
    const depth = d + p.depth;
    const [lo, hi] = key === "across" ? [p.rect.left, p.rect.right] : [p.rect.bottom, p.rect.top];
    least = Math.max(least, p[key] - hi * tan * depth);
    most = Math.min(most, p[key] - lo * tan * depth);
  }
  return least <= most ? (least + most) / 2 : null;
}

export interface Fit {
  readonly target: Vec3;
  readonly distance: number;
}

/** Points that must land inside a rectangle of the frame. */
export interface FitGroup {
  readonly points: readonly Vec3[];
  readonly rect: Rect;
}

/**
 * The nearest camera, looking from these angles, that shows every group's points inside its rectangle, and
 * the target that centres them there. `fov` is vertical, in degrees.
 */
export function fitInRect(groups: readonly FitGroup[], anchor: Vec3, azimuth: number, polar: number, aspect: number, fov: number): Fit {
  const { forward, right, up } = basis(azimuth, polar);
  const tanV = Math.tan(((fov / 2) * Math.PI) / 180);
  const tanH = tanV * Math.max(aspect, 0.2);
  const projected = groups.flatMap(({ points, rect }) =>
    points.map((point): Projected => {
      const v: Vec3 = [point[0] - anchor[0], point[1] - anchor[1], point[2] - anchor[2]];
      return { across: dot(v, right), rise: dot(v, up), depth: dot(v, forward), rect };
    }),
  );
  const nearest = Math.max(0.5, ...projected.map((p) => 0.5 - p.depth));
  const fits = (d: number) => window1d(projected, "across", tanH, d) !== null && window1d(projected, "rise", tanV, d) !== null;
  let lo = nearest;
  let hi = Math.max(nearest * 2, 10);
  while (!fits(hi) && hi < 1e4) hi *= 2;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  const a = window1d(projected, "across", tanH, hi) ?? 0;
  const b = window1d(projected, "rise", tanV, hi) ?? 0;
  return {
    target: [anchor[0] + a * right[0] + b * up[0], anchor[1] + a * right[1] + b * up[1], anchor[2] + a * right[2] + b * up[2]],
    distance: hi,
  };
}

/** Where a point lands in normalised device coordinates for a camera at this target, angles and distance. */
export function projectPoint(point: Vec3, fit: Fit, azimuth: number, polar: number, aspect: number, fov: number): [number, number] {
  const { forward, right, up } = basis(azimuth, polar);
  const tanV = Math.tan(((fov / 2) * Math.PI) / 180);
  const v: Vec3 = [point[0] - fit.target[0], point[1] - fit.target[1], point[2] - fit.target[2]];
  const depth = fit.distance + dot(v, forward);
  return [dot(v, right) / (depth * tanV * aspect), dot(v, up) / (depth * tanV)];
}

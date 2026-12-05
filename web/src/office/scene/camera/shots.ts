import type { CameraShot } from "../../timeline/now";
import { ROOM, type Layout, type Vec3 } from "../layout";
import { basis, fitInRect, inset, type FitGroup, type Rect, type Viewport } from "./fit";

/**
 * Where the camera goes for each shot, pure. A framing is a target plus angles and a distance, the way the
 * orbit controls think. The viewport is the rectangle the panels leave clear (the camera's frustum is set
 * to it, see SafeView), so each shot composes for exactly what the viewer can see.
 */

export const FOV = 26;

/** The orbit's limits: the user can't swing behind the walls, under the floor or out of the room's reach. */
export const LIMITS = {
  minDistance: 4.5,
  maxDistance: 90,
  minPolar: 0.2,
  maxPolar: 1.36,
  minAzimuth: -1.3,
  maxAzimuth: 1.95,
} as const;

/** Every shot the director can call, and the balcony, which the viewer can switch to. */
export type Shot = CameraShot | { readonly kind: "balcony" };

export interface Framing {
  readonly target: Vec3;
  readonly azimuth: number;
  readonly polar: number;
  readonly distance: number;
}

export interface ShotPose {
  readonly position: Vec3;
  readonly target: Vec3;
}

export interface ShotContext {
  readonly layout: Layout;
  /** The clear rectangle's size in CSS pixels: the canvas less what the panels cover. */
  readonly viewport: Viewport;
  /** Where a mind is now (its seat, or its spot on the way), or null when it isn't on the floor. */
  readonly mindAt: (id: string) => Vec3 | null;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const aspectOf = (viewport: Viewport): number => viewport.width / Math.max(1, viewport.height);

export function clampFraming(framing: Framing): Framing {
  return {
    target: framing.target,
    azimuth: clamp(framing.azimuth, LIMITS.minAzimuth, LIMITS.maxAzimuth),
    polar: clamp(framing.polar, LIMITS.minPolar, LIMITS.maxPolar),
    distance: clamp(framing.distance, LIMITS.minDistance, LIMITS.maxDistance),
  };
}

export function poseOf(framing: Framing): ShotPose {
  const { forward } = basis(framing.azimuth, framing.polar);
  const { target, distance } = framing;
  return { position: [target[0] - forward[0] * distance, target[1] - forward[1] * distance, target[2] - forward[2] * distance], target };
}

/** The framing of a camera at `position` looking at `target`. */
export function framingFrom(position: Vec3, target: Vec3): Framing {
  const v: Vec3 = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
  const distance = Math.hypot(v[0], v[1], v[2]);
  return { target, azimuth: Math.atan2(v[0], v[2]), polar: Math.acos(clamp(v[1] / (distance || 1), -1, 1)), distance };
}

/** A box's eight corners. */
export function corners(min: Vec3, max: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

const centre = (box: readonly [Vec3, Vec3]): Vec3 => [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2];

function fittedGroups(groups: readonly FitGroup[], anchor: Vec3, azimuth: number, polar: number, viewport: Viewport): Framing {
  const fit = fitInRect(groups, anchor, azimuth, polar, aspectOf(viewport), FOV);
  return clampFraming({ target: fit.target, azimuth, polar, distance: fit.distance });
}

const fitted = (box: readonly [Vec3, Vec3], azimuth: number, polar: number, viewport: Viewport, rect: Rect): Framing =>
  fittedGroups([{ points: corners(box[0], box[1]), rect }], centre(box), azimuth, polar, viewport);

/** The room as the wide shot frames it: floor, plinth and walls. */
export const ROOM_BOX: readonly [Vec3, Vec3] = [[ROOM.minX, -0.6, ROOM.minZ], [ROOM.maxX, ROOM.wallHeight, ROOM.maxZ]];
/** The floor and its plinth. */
export const FLOOR_BOX: readonly [Vec3, Vec3] = [[ROOM.minX, -0.6, ROOM.minZ], [ROOM.maxX, 0.2, ROOM.maxZ]];
/** The hero angle: from the front right, so both walls show their inside faces, like a diorama on a table. */
export const WIDE = { azimuth: 0.48, polar: 1.07 } as const;
/** How much of the frame the whole diorama may fill: nine tenths across, a little air above and below. */
export const WIDE_RECT: Rect = inset(0.05, 0.05, 0.06);

/** The whole diorama, as large as the clear rectangle allows. */
export function wideFraming(viewport: Viewport, angles: { readonly azimuth: number; readonly polar: number } = WIDE): Framing {
  const groups: FitGroup[] = [{ points: corners(ROOM_BOX[0], ROOM_BOX[1]), rect: WIDE_RECT }];
  return fittedGroups(groups, centre(FLOOR_BOX), angles.azimuth, angles.polar, viewport);
}

/** From the CFO's balcony, over its curved rail, which runs level along the bottom of the frame. */
const BALCONY: ShotPose = { position: [-12.15, 5.45, 7.26], target: [1, 0.6, -2.6] };

function boardFraming(layout: Layout, viewport: Viewport): Framing {
  const { center, width, height } = layout.anchors.board;
  const box: [Vec3, Vec3] = [[center[0] - width / 2, center[1] - height / 2 - 0.35, center[2]], [center[0] + width / 2, center[1] + height / 2, center[2] + 0.2]];
  return fitted(box, 0.12, 1.3, viewport, inset(0.07));
}

function mindFraming(at: Vec3, viewport: Viewport): Framing {
  const box: [Vec3, Vec3] = [[at[0] - 1.1, 0.1, at[2] - 0.7], [at[0] + 1.1, 3.0, at[2] + 1.1]];
  return fitted(box, 0.38, 1.08, viewport, inset(0.12));
}

function doorFraming(layout: Layout, viewport: Viewport): Framing {
  const { front, door } = layout.anchors.lift;
  const box: [Vec3, Vec3] = [[door[0] - 2.4, 0, door[2] - 0.4], [door[0] + 3.2, 3.4, front[2] + 2.2]];
  return fitted(box, 0.34, 1.1, viewport, inset(0.08));
}

/** The client's glass office, centred, with room above the client for the score's stamp. */
function clientFraming(layout: Layout, viewport: Viewport): Framing {
  const { min, max } = layout.anchors.client;
  const box: [Vec3, Vec3] = [[min[0] + 0.2, 0, min[1] + 0.6], [max[0] - 0.1, 3.5, max[1] + 0.3]];
  return fitted(box, 0.18, 1.02, viewport, inset(0.08));
}

/** The framing for a shot. A mind that isn't on the floor falls back to the wide view. */
export function framingFor(shot: Shot, context: ShotContext): Framing {
  const { layout, viewport } = context;
  switch (shot.kind) {
    case "balcony":
      return clampFraming(framingFrom(BALCONY.position, BALCONY.target));
    case "board":
      return boardFraming(layout, viewport);
    case "door":
      return doorFraming(layout, viewport);
    case "client":
      return clientFraming(layout, viewport);
    case "mind": {
      const at = context.mindAt(shot.mind);
      return at === null ? wideFraming(viewport) : mindFraming(at, viewport);
    }
    default:
      return wideFraming(viewport);
  }
}

/** The camera before the canvas has measured itself: the wide shot on a 1920×1080 screen. */
export const OPENING_VIEW: ShotPose = poseOf(wideFraming({ width: 1920, height: 1080 }));

/** A key that changes when the director should move: the shot's kind, and its mind for a mind shot. */
export function shotKey(shot: Shot): string {
  return shot.kind === "mind" ? `mind:${shot.mind}` : shot.kind;
}

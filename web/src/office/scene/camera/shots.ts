import type { CameraShot } from "../../timeline/now";
import { ROOM, type Layout, type Vec3 } from "../layout";

/**
 * Where the camera goes for each shot, pure. A framing is a target plus angles and a distance, the way the
 * orbit controls think; the distance is fitted to the viewport's aspect so the subject stays in frame on any
 * screen. Angles follow camera-controls: azimuth turns about the vertical from +z towards +x, polar is
 * measured down from straight overhead.
 */

export const FOV = 26;

/** The orbit's limits: the user can't swing behind the walls, under the floor or out of the room's reach. */
export const LIMITS = {
  minDistance: 4.5,
  maxDistance: 80,
  minPolar: 0.2,
  maxPolar: 1.36,
  minAzimuth: -1.3,
  maxAzimuth: 1.95,
} as const;

/** The opening view from the CFO's balcony, and every shot the director can call. */
export type Shot = CameraShot | { readonly kind: "cfo" };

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
  /** Width over height of the viewport. */
  readonly aspect: number;
  /** Where a mind is now (its seat, or its spot on the way), or null when it isn't on the floor. */
  readonly mindAt: (id: string) => Vec3 | null;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);
const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** From the target towards the camera, as a unit vector. */
function offsetDirection(azimuth: number, polar: number): Vec3 {
  return [
    Math.sin(polar) * Math.sin(azimuth),
    Math.cos(polar),
    Math.sin(polar) * Math.cos(azimuth),
  ];
}

function basis(
  azimuth: number,
  polar: number,
): { forward: Vec3; right: Vec3; up: Vec3 } {
  const back = offsetDirection(azimuth, polar);
  const forward: Vec3 = [-back[0], -back[1], -back[2]];
  const flat = Math.hypot(forward[0], forward[2]) || 1;
  const right: Vec3 = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return { forward, right, up };
}

/** The least distance at which every point is inside the view, with `margin` (0..1) of the view kept free. */
export function fitDistance(
  points: readonly Vec3[],
  target: Vec3,
  azimuth: number,
  polar: number,
  aspect: number,
  margin = 0.06,
): number {
  const tanV = Math.tan(((FOV / 2) * Math.PI) / 180) * (1 - margin);
  const tanH = tanV * Math.max(aspect, 0.2);
  const { forward, right, up } = basis(azimuth, polar);
  let distance = 0;
  for (const point of points) {
    const v = sub(point, target);
    const depth = dot(v, forward);
    distance = Math.max(
      distance,
      Math.abs(dot(v, right)) / tanH - depth,
      Math.abs(dot(v, up)) / tanV - depth,
    );
  }
  return distance;
}

/** Keeps a framing inside the orbit's limits, as the controls would. */
export function clampFraming(framing: Framing): Framing {
  return {
    target: framing.target,
    azimuth: clamp(framing.azimuth, LIMITS.minAzimuth, LIMITS.maxAzimuth),
    polar: clamp(framing.polar, LIMITS.minPolar, LIMITS.maxPolar),
    distance: clamp(framing.distance, LIMITS.minDistance, LIMITS.maxDistance),
  };
}

export function poseOf(framing: Framing): ShotPose {
  const direction = offsetDirection(framing.azimuth, framing.polar);
  const { target, distance } = framing;
  return {
    position: [
      target[0] + direction[0] * distance,
      target[1] + direction[1] * distance,
      target[2] + direction[2] * distance,
    ],
    target,
  };
}

/** The framing that puts the camera at `position` looking at `target`. */
export function framingFrom(position: Vec3, target: Vec3): Framing {
  const v = sub(position, target);
  const distance = Math.hypot(v[0], v[1], v[2]);
  return {
    target,
    azimuth: Math.atan2(v[0], v[2]),
    polar: Math.acos(clamp(v[1] / (distance || 1), -1, 1)),
    distance,
  };
}

/** A box's eight corners, for fitting. */
function corners(min: Vec3, max: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]])
      for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

const fitted = (
  target: Vec3,
  azimuth: number,
  polar: number,
  box: readonly [Vec3, Vec3],
  aspect: number,
  margin?: number,
): Framing =>
  clampFraming({
    target,
    azimuth,
    polar,
    distance: fitDistance(
      corners(box[0], box[1]),
      target,
      azimuth,
      polar,
      aspect,
      margin,
    ),
  });

const ROOM_BOX: readonly [Vec3, Vec3] = [
  [ROOM.minX, 0, ROOM.minZ],
  [ROOM.maxX, ROOM.wallHeight, ROOM.maxZ],
];

/**
 * The opening view: the whole floor from the front, a little left of centre, so the CFO's balcony stands in
 * the near corner and both walls show their inside faces, like a diorama on a table.
 */
const cfoFraming = (aspect: number): Framing =>
  fitted([-1.4, 0.3, 0.6], 0.3, 0.97, ROOM_BOX, aspect, 0.015);

/** The opening view's pose on a 16:9 screen, for the camera before the canvas has measured itself. */
export const CFO_VIEW: ShotPose = poseOf(cfoFraming(16 / 9));

function boardFraming(layout: Layout, aspect: number): Framing {
  const { center, width, height } = layout.anchors.board;
  const box: [Vec3, Vec3] = [
    [center[0] - width / 2, center[1] - height / 2, center[2]],
    [center[0] + width / 2, center[1] + height / 2, center[2] + 0.2],
  ];
  return fitted(
    [center[0], center[1] - 0.25, center[2]],
    0.14,
    1.3,
    box,
    aspect,
    0.1,
  );
}

function mindFraming(at: Vec3, aspect: number): Framing {
  const target: Vec3 = [at[0], 1.25, at[2] + 0.25];
  const box: [Vec3, Vec3] = [
    [at[0] - 1.1, 0.2, at[2] - 0.6],
    [at[0] + 1.1, 2.6, at[2] + 1.0],
  ];
  return fitted(target, 0.38, 1.1, box, aspect, 0.08);
}

function doorFraming(layout: Layout, aspect: number): Framing {
  const { front, door } = layout.anchors.lift;
  const box: [Vec3, Vec3] = [
    [door[0] - 2.6, 0, door[2] - 0.4],
    [door[0] + 3.4, 3.2, front[2] + 2.4],
  ];
  return fitted(
    [front[0] + 0.6, 1.2, front[2] + 0.4],
    0.34,
    1.12,
    box,
    aspect,
    0.06,
  );
}

function clientFraming(layout: Layout, aspect: number): Framing {
  const { min, max } = layout.anchors.client;
  const box: [Vec3, Vec3] = [
    [min[0], 0, min[1]],
    [max[0], 2.8, max[1] + 0.6],
  ];
  return fitted(
    [(min[0] + max[0]) / 2, 1.1, (min[1] + max[1]) / 2],
    -0.36,
    1.1,
    box,
    aspect,
    0.06,
  );
}

/** The framing for a shot. A mind that isn't on the floor falls back to the wide view. */
export function framingFor(shot: Shot, context: ShotContext): Framing {
  const { layout, aspect } = context;
  switch (shot.kind) {
    case "cfo":
      return cfoFraming(aspect);
    case "board":
      return boardFraming(layout, aspect);
    case "door":
      return doorFraming(layout, aspect);
    case "client":
      return clientFraming(layout, aspect);
    case "mind": {
      const at = context.mindAt(shot.mind);
      if (at !== null) return mindFraming(at, aspect);
      return fitted([0, 0.4, 0.4], 0.6, 0.98, ROOM_BOX, aspect, 0.03);
    }
    default:
      return fitted([0, 0.4, 0.4], 0.6, 0.98, ROOM_BOX, aspect, 0.03);
  }
}

/** A key that changes when the director should move: the shot's kind, and its mind for a mind shot. */
export function shotKey(shot: Shot): string {
  return shot.kind === "mind" ? `mind:${shot.mind}` : shot.kind;
}

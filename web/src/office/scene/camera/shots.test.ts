import { describe, expect, it } from "vitest";
import { buildLayout, DEFAULT_DESKS, ROOM, type Vec3 } from "../layout";
import {
  CFO_VIEW,
  fitDistance,
  framingFor,
  framingFrom,
  LIMITS,
  poseOf,
  shotKey,
  type Framing,
  type Shot,
} from "./shots";

const layout = buildLayout(DEFAULT_DESKS);
const seat = layout.byPit.research[3]?.seat ?? [0, 0, 0];
const context = (aspect: number) => ({
  layout,
  aspect,
  mindAt: (id: string): Vec3 | null => (id === "m04" ? seat : null),
});
const SHOTS: readonly Shot[] = [
  { kind: "cfo" },
  { kind: "wide" },
  { kind: "board" },
  { kind: "mind", mind: "m04" },
  { kind: "door" },
  { kind: "client" },
];

function within(framing: Framing): void {
  expect(framing.distance).toBeGreaterThanOrEqual(LIMITS.minDistance);
  expect(framing.distance).toBeLessThanOrEqual(LIMITS.maxDistance);
  expect(framing.polar).toBeGreaterThanOrEqual(LIMITS.minPolar);
  expect(framing.polar).toBeLessThanOrEqual(LIMITS.maxPolar);
  expect(framing.azimuth).toBeGreaterThanOrEqual(LIMITS.minAzimuth);
  expect(framing.azimuth).toBeLessThanOrEqual(LIMITS.maxAzimuth);
}

describe("the camera's shots", () => {
  it("keeps every shot inside the orbit's limits, on wide and tall screens", () => {
    for (const aspect of [16 / 9, 4 / 3, 9 / 16, 21 / 9])
      for (const shot of SHOTS) within(framingFor(shot, context(aspect)));
  });

  it("opens on the whole floor from the front, the CFO's balcony in the near corner", () => {
    const framing = framingFor({ kind: "cfo" }, context(16 / 9));
    const pose = poseOf(framing);
    CFO_VIEW.position.forEach((value, axis) =>
      expect(pose.position[axis]).toBeCloseTo(value),
    );
    expect(pose.position[2]).toBeGreaterThan(ROOM.maxZ);
    expect(pose.position[1]).toBeGreaterThan(layout.anchors.balcony.floorY);
    // Both walls show their inside faces: the camera stands right of the left wall's line of sight.
    expect(framing.azimuth).toBeGreaterThan(0);
    const room: Vec3[] = [
      [ROOM.minX, 0, ROOM.minZ],
      [ROOM.maxX, 0, ROOM.maxZ],
      [ROOM.minX, ROOM.wallHeight, ROOM.minZ],
      [ROOM.maxX, 0, ROOM.minZ],
      [ROOM.minX, 0, ROOM.maxZ],
    ];
    expect(framing.distance).toBeGreaterThanOrEqual(
      fitDistance(
        room,
        framing.target,
        framing.azimuth,
        framing.polar,
        16 / 9,
        0,
      ) - 1e-6,
    );
  });

  it("fits the whole room in the wide shot, standing further back on a tall screen", () => {
    const wide = framingFor({ kind: "wide" }, context(16 / 9));
    const tall = framingFor({ kind: "wide" }, context(9 / 16));
    expect(tall.distance).toBeGreaterThan(wide.distance);
    const room: Vec3[] = [
      [ROOM.minX, 0, ROOM.minZ],
      [ROOM.maxX, 0, ROOM.maxZ],
      [ROOM.minX, ROOM.wallHeight, ROOM.minZ],
      [ROOM.maxX, 0, ROOM.minZ],
      [ROOM.minX, 0, ROOM.maxZ],
    ];
    expect(
      fitDistance(room, wide.target, wide.azimuth, wide.polar, 16 / 9, 0),
    ).toBeLessThanOrEqual(wide.distance + 1e-6);
  });

  it("goes close on a mind at its desk, and wide when the mind isn't on the floor", () => {
    const mind = framingFor({ kind: "mind", mind: "m04" }, context(16 / 9));
    expect(mind.distance).toBeLessThan(12);
    expect(
      Math.hypot(mind.target[0] - seat[0], mind.target[2] - seat[2]),
    ).toBeLessThan(0.5);
    expect(
      framingFor({ kind: "mind", mind: "nobody" }, context(16 / 9)),
    ).toEqual(framingFor({ kind: "wide" }, context(16 / 9)));
  });

  it("round-trips a camera position through a framing", () => {
    const framing = framingFrom([4, 6, 9], [1, 0.5, -1]);
    poseOf(framing).position.forEach((value, axis) =>
      expect(value).toBeCloseTo([4, 6, 9][axis] ?? 0),
    );
    expect(shotKey({ kind: "mind", mind: "m04" })).toBe("mind:m04");
    expect(shotKey({ kind: "board" })).toBe("board");
  });
});

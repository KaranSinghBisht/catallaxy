import { describe, expect, it } from "vitest";
import { buildLayout, DEFAULT_DESKS, type Vec3 } from "../layout";
import { inset, projectPoint, type Rect, type Viewport } from "./fit";
import { corners, FOV, framingFor, framingFrom, LIMITS, OPENING_VIEW, poseOf, ROOM_BOX, shotKey, WIDE_RECT, type Framing, type Shot } from "./shots";

const layout = buildLayout({ research: 13, execution: 13, math: 3, memo: 19 });
const seat = layout.byPit.research[3]?.seat ?? [0, 0, 0];
/** Clear rectangles: a full window with no panels, a 1280×720 recording, and a window with the panels open. */
const WINDOW: Viewport = { width: 1909, height: 1053 };
const RECORDING: Viewport = { width: 1280, height: 720 };
const PANELS: Viewport = { width: 921, height: 660 };
const VIEWPORTS: readonly Viewport[] = [WINDOW, RECORDING, { width: 1024, height: 768 }, { width: 720, height: 1280 }, { width: 2560, height: 1080 }];
const context = (viewport: Viewport) => ({ layout, viewport, mindAt: (id: string): Vec3 | null => (id === "m04" ? seat : null) });
const SHOTS: readonly Shot[] = [{ kind: "balcony" }, { kind: "wide" }, { kind: "board" }, { kind: "mind", mind: "m04" }, { kind: "door" }, { kind: "client" }];

function within(framing: Framing): void {
  expect(framing.distance).toBeGreaterThanOrEqual(LIMITS.minDistance);
  expect(framing.distance).toBeLessThanOrEqual(LIMITS.maxDistance);
  expect(framing.polar).toBeGreaterThanOrEqual(LIMITS.minPolar);
  expect(framing.polar).toBeLessThanOrEqual(LIMITS.maxPolar);
  expect(framing.azimuth).toBeGreaterThanOrEqual(LIMITS.minAzimuth);
  expect(framing.azimuth).toBeLessThanOrEqual(LIMITS.maxAzimuth);
}

const aspect = (viewport: Viewport): number => viewport.width / viewport.height;
const project = (point: Vec3, framing: Framing, viewport: Viewport) => projectPoint(point, framing, framing.azimuth, framing.polar, aspect(viewport), FOV);

function expectInside(points: readonly Vec3[], framing: Framing, viewport: Viewport, rect: Rect): void {
  for (const point of points) {
    const [x, y] = project(point, framing, viewport);
    expect(x).toBeGreaterThanOrEqual(rect.left - 1e-3);
    expect(x).toBeLessThanOrEqual(rect.right + 1e-3);
    expect(y).toBeGreaterThanOrEqual(rect.bottom - 1e-3);
    expect(y).toBeLessThanOrEqual(rect.top + 1e-3);
  }
}

describe("the camera's shots", () => {
  it("keeps every shot inside the orbit's limits, on wide, small and tall screens", () => {
    for (const viewport of VIEWPORTS) for (const shot of SHOTS) within(framingFor(shot, context(viewport)));
  });

  it("frames the whole diorama as large as the clear rectangle allows", () => {
    for (const viewport of [WINDOW, RECORDING, PANELS]) {
      const wide = framingFor({ kind: "wide" }, context(viewport));
      const room = corners(ROOM_BOX[0], ROOM_BOX[1]);
      expectInside(room, wide, viewport, WIDE_RECT);
      const xs = room.map((point) => project(point, wide, viewport)[0]);
      const ys = room.map((point) => project(point, wide, viewport)[1]);
      const tight = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      expect(tight).toBeGreaterThan(1.8);
      // Both walls show their inside faces: the camera stands to the right of the left wall.
      expect(wide.azimuth).toBeGreaterThan(0.2);
    }
    const tall = framingFor({ kind: "wide" }, context({ width: 720, height: 1280 }));
    expect(tall.distance).toBeGreaterThan(framingFor({ kind: "wide" }, context(WINDOW)).distance);
  });

  it("opens on the wide shot", () => {
    const wide = poseOf(framingFor({ kind: "wide" }, context({ width: 1920, height: 1080 })));
    OPENING_VIEW.position.forEach((value, axis) => expect(wide.position[axis]).toBeCloseTo(value));
  });

  it("keeps the board, the client's office and a mind inside the clear rectangle", () => {
    for (const viewport of [WINDOW, RECORDING, PANELS]) {
      const { center, width, height } = layout.anchors.board;
      const board = framingFor({ kind: "board" }, context(viewport));
      expectInside(corners([center[0] - width / 2, center[1] - height / 2, center[2]], [center[0] + width / 2, center[1] + height / 2, center[2]]), board, viewport, inset(0.07));
      const { min, max } = layout.anchors.client;
      const client = framingFor({ kind: "client" }, context(viewport));
      const office = corners([min[0] + 0.2, 0, min[1] + 0.6], [max[0] - 0.1, 2.6, max[1] + 0.3]);
      expectInside(office, client, viewport, inset(0.08));
      const [officeX] = project([(min[0] + max[0]) / 2, 1.2, (min[1] + max[1]) / 2], client, viewport);
      expect(Math.abs(officeX)).toBeLessThan(0.15);
      const mind = framingFor({ kind: "mind", mind: "m04" }, context(viewport));
      expect(mind.distance).toBeLessThan(16);
      expect(Math.abs(project([seat[0], 1.2, seat[2]], mind, viewport)[0])).toBeLessThan(0.15);
    }
  });

  it("goes wide when the mind isn't on the floor", () => {
    expect(framingFor({ kind: "mind", mind: "nobody" }, context(WINDOW))).toEqual(framingFor({ kind: "wide" }, context(WINDOW)));
  });

  it("stands on the CFO's balcony for the balcony view", () => {
    const { position } = poseOf(framingFor({ kind: "balcony" }, context(WINDOW)));
    const { min, max, floorY } = layout.anchors.balcony;
    expect(position[0]).toBeGreaterThan(min[0]);
    expect(position[0]).toBeLessThan(max[0]);
    expect(position[2]).toBeGreaterThan(min[1]);
    expect(position[2]).toBeLessThan(max[1]);
    expect(position[1]).toBeGreaterThan(floorY + 1.5);
  });

  it("round-trips a camera position through a framing", () => {
    const framing = framingFrom([4, 6, 9], [1, 0.5, -1]);
    poseOf(framing).position.forEach((value, axis) => expect(value).toBeCloseTo([4, 6, 9][axis] ?? 0));
    expect(shotKey({ kind: "mind", mind: "m04" })).toBe("mind:m04");
    expect(shotKey({ kind: "board" })).toBe("board");
  });
});

describe("the default desks", () => {
  it("still frame the wide shot", () => {
    within(framingFor({ kind: "wide" }, { layout: buildLayout(DEFAULT_DESKS), viewport: RECORDING, mindAt: () => null }));
  });
});

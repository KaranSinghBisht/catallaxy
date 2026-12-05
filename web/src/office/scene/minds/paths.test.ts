import { describe, expect, it } from "vitest";
import { buildLayout, DESK, type DeskSlot, type Vec3 } from "../layout";
import { pointOnRoute, routeTo } from "./paths";

const layout = buildLayout({ research: 16, execution: 12, math: 4, memo: 12 });

/** True when the point is over a desk top or chair (other than at the mind's own seat). */
function onFurniture(point: Vec3, own: DeskSlot): boolean {
  return layout.slots.some((slot) => {
    if (slot === own) return false;
    const [x, , z] = slot.seat;
    return Math.abs(point[0] - x) < DESK.width / 2 - 0.05 && point[2] > z - 0.3 && point[2] < z + DESK.offsetZ + DESK.depth / 2 - 0.05;
  });
}

describe("the way between the lift and a desk", () => {
  it("starts in the lift's doorway and ends in the mind's chair, facing forward", () => {
    for (const slot of layout.slots) {
      const route = routeTo(layout, slot);
      const start = pointOnRoute(route, 0).position;
      const end = pointOnRoute(route, 1);
      expect(start[0]).toBeCloseTo(layout.anchors.lift.door[0]);
      expect(start[2]).toBeCloseTo(layout.anchors.lift.door[2]);
      expect(end.position[0]).toBeCloseTo(slot.seat[0]);
      expect(end.position[2]).toBeCloseTo(slot.seat[2]);
      expect(end.position[1]).toBeCloseTo(0);
    }
  });

  it("never crosses another desk or chair on the way", () => {
    for (const slot of layout.slots) {
      const route = routeTo(layout, slot);
      for (let k = 0; k <= 1; k += 0.005) expect(onFurniture(pointOnRoute(route, k).position, slot), `${slot.pit}${slot.desk} at ${k.toFixed(3)}`).toBe(false);
    }
  });

  it("hops: off the floor between landings, down at each landing", () => {
    const route = routeTo(layout, layout.slots[7] ?? layout.slots[0]!);
    const heights = Array.from({ length: 200 }, (_, i) => pointOnRoute(route, i / 199).position[1]);
    expect(Math.max(...heights)).toBeGreaterThan(0.15);
    expect(Math.min(...heights)).toBeLessThan(0.02);
    expect(route.hops).toBeGreaterThan(5);
  });

  it("faces the way it is going and clamps travel to the route", () => {
    const route = routeTo(layout, layout.byPit.memo[0]!);
    const out = pointOnRoute(route, 0.01);
    expect(out.heading).toBeCloseTo(0);
    expect(pointOnRoute(route, 2).position).toEqual(pointOnRoute(route, 1).position);
    expect(pointOnRoute(route, Number.NaN).position).toEqual(pointOnRoute(route, 1).position);
  });
});

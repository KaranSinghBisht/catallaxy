import { describe, expect, it } from "vitest";
import {
  buildLayout,
  DEFAULT_DESKS,
  DESK,
  onDesk,
  PITS,
  ROOM,
  slotFor,
  type DeskSlot,
  type Layout,
} from "./layout";

/** A desk's footprint on the floor, chair included. */
function footprint(slot: DeskSlot): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const [x, , z] = slot.seat;
  return {
    minX: x - DESK.width / 2,
    maxX: x + DESK.width / 2,
    minZ: z - 0.35,
    maxZ: z + DESK.offsetZ + DESK.depth / 2,
  };
}

const overlaps = (a: DeskSlot, b: DeskSlot): boolean => {
  const p = footprint(a);
  const q = footprint(b);
  return (
    p.minX < q.maxX - 1e-6 &&
    q.minX < p.maxX - 1e-6 &&
    p.minZ < q.maxZ - 1e-6 &&
    q.minZ < p.maxZ - 1e-6
  );
};

function expectSound(layout: Layout): void {
  for (const slot of layout.slots) {
    const box = footprint(slot);
    expect(box.minX).toBeGreaterThanOrEqual(ROOM.minX + 0.3);
    expect(box.maxX).toBeLessThanOrEqual(ROOM.maxX);
    expect(box.minZ).toBeGreaterThan(ROOM.minZ + 4);
    expect(box.maxZ).toBeLessThanOrEqual(ROOM.maxZ - 0.3);
  }
  for (const [i, a] of layout.slots.entries())
    for (const b of layout.slots.slice(i + 1))
      expect(overlaps(a, b), `${a.pit}${a.desk} vs ${b.pit}${b.desk}`).toBe(
        false,
      );
}

describe("the floor plan", () => {
  it("gives every pit the desks it asks for, numbered across the floor", () => {
    const layout = buildLayout(DEFAULT_DESKS);
    for (const pit of PITS)
      expect(layout.byPit[pit]).toHaveLength(DEFAULT_DESKS[pit]);
    expect(layout.slots.map((slot) => slot.index)).toEqual(
      layout.slots.map((_, index) => index),
    );
    expect(layout.rugs).toHaveLength(4);
  });

  it("keeps every desk inside the room and clear of the others, for the default and for run-2's 44 desks", () => {
    expectSound(buildLayout(DEFAULT_DESKS));
    expectSound(
      buildLayout({ research: 16, execution: 12, math: 4, memo: 12 }),
    );
    expectSound(buildLayout({ research: 11, execution: 3, math: 4, memo: 14 }));
  });

  it("gives a crowded memo desk one more column instead of running past the room's front (run-3)", () => {
    const run3 = buildLayout({
      research: 13,
      execution: 13,
      math: 3,
      memo: 19,
    });
    expectSound(run3);
    expect(run3.byPit.memo).toHaveLength(19);
    const full = buildLayout({
      research: 30,
      execution: 16,
      math: 4,
      memo: 30,
    });
    expectSound(full);
    expect(full.byPit.memo).toHaveLength(24);
    expect(slotFor(full, "memo", 27)).toEqual(full.byPit.memo[3]);
  });

  it("keeps the desks off the balcony's corner and out of the client's office", () => {
    const layout = buildLayout({
      research: 16,
      execution: 12,
      math: 4,
      memo: 12,
    });
    const { balcony, client } = layout.anchors;
    for (const slot of layout.slots) {
      const box = footprint(slot);
      const underBalcony =
        box.minX < balcony.max[0] + 0.2 && box.maxZ > balcony.min[1];
      const inOffice = box.maxX > client.min[0] && box.minZ < client.max[1];
      expect(underBalcony || inOffice, `${slot.pit}${slot.desk}`).toBe(false);
    }
  });

  it("copes with pits that need no desks and with nonsense counts", () => {
    const layout = buildLayout({
      research: 0,
      execution: Number.NaN,
      math: -3,
      memo: 2.7,
    });
    expect(layout.slots).toHaveLength(2);
    expect(layout.rugs.map((rug) => rug.pit)).toEqual(["memo"]);
    expect(slotFor(layout, "research", 0)).toBeNull();
  });

  it("wraps a desk number past the pit's last desk instead of failing", () => {
    const layout = buildLayout(DEFAULT_DESKS);
    expect(slotFor(layout, "math", 4)).toEqual(layout.byPit.math[1]);
    expect(onDesk([1, 0, 2], DESK.stack)).toEqual([
      1 + DESK.stack[0],
      DESK.stack[1],
      2 + DESK.stack[2],
    ]);
  });
});

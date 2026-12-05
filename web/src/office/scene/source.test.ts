import { describe, expect, it } from "vitest";
import { compileTimeline } from "../timeline/compile";
import { loadPublished } from "../timeline/testing";
import { createBus } from "./bus";
import { FIXTURE_LOOP, FIXTURE_POSES, fixtureStateAt } from "./fixture";
import { buildLayout } from "./layout";
import { fixtureSource, timelineSource } from "./source";

describe("the fixture", () => {
  it("shows every pose over its loop, with progress inside 0..1, and coins always flying", () => {
    const seen = new Set<string>();
    for (let t = 0; t < FIXTURE_LOOP; t += 0.5) {
      const floor = fixtureStateAt(t);
      expect(floor.minds).toHaveLength(12);
      expect(floor.coins.length).toBeGreaterThan(0);
      for (const mind of floor.minds) {
        seen.add(mind.pose);
        expect(mind.progress).toBeGreaterThanOrEqual(0);
        expect(mind.progress).toBeLessThan(1);
      }
      for (const coin of floor.coins) expect(coin.progress).toBeGreaterThanOrEqual(0);
    }
    expect([...seen].sort()).toEqual([...FIXTURE_POSES].sort());
  });

  it("is a pure function of t that loops", () => {
    expect(fixtureStateAt(12.5)).toEqual(fixtureStateAt(12.5));
    expect(fixtureStateAt(12.5 + FIXTURE_LOOP).minds).toEqual(fixtureStateAt(12.5).minds);
  });

  it("seats every fixture mind", () => {
    const source = fixtureSource();
    const bus = createBus(source, buildLayout(source.desks));
    for (const mind of source.minds.keys()) expect(bus.seats.has(mind)).toBe(true);
  });
});

describe("a real run on the floor", () => {
  it("seats every mind of run-2 at a desk of its own pit, and never two present minds at one desk", async () => {
    const timeline = compileTimeline(await loadPublished("run-2"));
    const source = timelineSource(timeline);
    const bus = createBus(source, buildLayout(source.desks));
    expect(bus.seats.size).toBe(timeline.minds.length);
    for (const mind of timeline.minds) expect(bus.seats.get(mind.id)?.slot.pit).toBe(mind.pit);
    for (let t = 0; t < timeline.duration; t += 1.5) {
      const floor = source.stateAt(t);
      const desks = floor.minds.map((mind) => bus.seats.get(mind.id)?.slot.index);
      expect(new Set(desks).size, `t=${t}`).toBe(desks.length);
      for (const coin of floor.coins) for (const party of [coin.from, coin.to]) if (party !== "house" && party !== "client") expect(bus.seats.has(party)).toBe(true);
    }
  });
});

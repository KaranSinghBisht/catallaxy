import { describe, expect, it } from "vitest";
import { countedPct, freshPointAt, pointAt, poolYieldsAt, yieldOf, type YieldPoint } from "./yields";
import { POOLS } from "./testing-place";

const at = (iso: string): number => Date.parse(iso) / 1000;
const points: YieldPoint[] = [
  { timestamp: "2026-12-01T23:01:26.758Z", tvlUsd: 486_342, apy: 6.11927, apyBase: 0.481, apyReward: 5.63827 },
  { timestamp: "2026-12-02T23:01:11.352Z", tvlUsd: 479_858, apy: 6.08366, apyBase: 0.44233, apyReward: 5.64133 },
  { timestamp: "2026-12-03T23:01:36.872Z", tvlUsd: 485_336, apy: 6.09827, apyBase: 0.43155, apyReward: 5.66672 },
];

describe("a pool's figures on a day", () => {
  it("are the last recorded at or before the moment", () => {
    expect(pointAt(points, at("2026-12-04T01:51:18Z"))?.tvlUsd).toBe(485_336);
    expect(pointAt(points, at("2026-12-03T23:01:36.872Z"))?.tvlUsd).toBe(485_336);
    expect(pointAt(points, at("2026-12-03T12:00:00Z"))?.tvlUsd).toBe(479_858);
  });

  it("do not exist before the pool's first record", () => {
    expect(pointAt(points, at("2026-11-30T00:00:00Z"))).toBeNull();
  });

  it("are not that day's when DeFiLlama's history has a gap of more than three days", () => {
    expect(freshPointAt(points, at("2026-12-06T23:01:36Z"))?.tvlUsd).toBe(485_336);
    expect(freshPointAt(points, at("2026-12-07T00:00:00Z"))).toBeNull();
  });

  it("count a missing part as zero and a missing total as the sum of its parts", () => {
    const row = yieldOf("p", { timestamp: "2026-12-03T23:00:00Z", tvlUsd: null, apy: null, apyBase: 2.5, apyReward: null });
    expect(row).toMatchObject({ tvlUsd: 0, apyPct: 2.5, feesPct: 2.5, rewardsPct: 0 });
  });

  it("count fees only when the brief says so", () => {
    const row = yieldOf("p", points[2] as YieldPoint);
    expect(countedPct(row, false)).toBe(6.09827);
    expect(countedPct(row, true)).toBe(0.43155);
  });

  it("leave out pools with no figures yet", async () => {
    const charts: Record<string, YieldPoint[]> = { [POOLS.sauceHbar.pool]: points, [POOLS.hbarDovu.pool]: [] };
    const rows = await poolYieldsAt([POOLS.sauceHbar, POOLS.hbarDovu], at("2026-12-04T01:51:18Z"), async (pool) => charts[pool] ?? []);
    expect(rows.map((row) => row.pool)).toEqual([POOLS.sauceHbar.pool]);
    expect(rows[0]?.date).toBe("2026-12-03T23:01:36.872Z");
  });
});

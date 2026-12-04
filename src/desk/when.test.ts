import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../chain/mirror", () => ({ mirrorGet: vi.fn() }));
import { mirrorGet } from "../chain/mirror";
import { blockAt, consensusOf, isoSecond, secondsOf } from "./when";

const NOV_20 = Date.UTC(2026, 10, 20, 14, 5) / 1000;

describe("times", () => {
  it("reads ISO 8601 times with a zone, and Hedera timestamps", () => {
    expect(secondsOf("2026-11-20T14:05:00Z")).toBe(NOV_20);
    expect(secondsOf("2026-11-20T19:35:00+05:30")).toBe(NOV_20);
    expect(secondsOf("2026-11-20T14:05Z")).toBe(NOV_20);
    expect(secondsOf("1796349082.073210104")).toBeCloseTo(1_796_349_082.07321, 5);
  });

  it("refuses a time without a zone, a date alone, words and impossible dates", () => {
    for (const bad of ["2026-11-20T14:05:00", "2026-11-20", "Nov 20", "", "2026-13-45T99:99:00Z"]) expect(secondsOf(bad), bad).toBeNull();
  });

  it("writes Hedera timestamps to the millisecond and brief times to the second", () => {
    expect(consensusOf(1_796_349_082.0732)).toBe("1796349082.073000000");
    expect(isoSecond(NOV_20 + 7.9)).toBe("2026-11-20T14:05:07Z");
  });
});

describe("the block at a time", () => {
  afterEach(() => vi.mocked(mirrorGet).mockReset());

  it("asks the mirror node for the last block that started at or before it", async () => {
    vi.mocked(mirrorGet).mockResolvedValue({ blocks: [{ number: 43_000_000, timestamp: { from: "1795000000.123456789" } }] });
    expect(await blockAt("testnet", 1_795_000_001)).toEqual({ block: 43_000_000, timestamp: "1795000000.123456789" });
    expect(mirrorGet).toHaveBeenCalledWith("testnet", "/api/v1/blocks?timestamp=lte:1795000001.000000000&order=desc&limit=1");
  });

  it("throws when there is none", async () => {
    vi.mocked(mirrorGet).mockResolvedValue({ blocks: [] });
    await expect(blockAt("mainnet", 1)).rejects.toThrow(/no block at or before/);
  });
});

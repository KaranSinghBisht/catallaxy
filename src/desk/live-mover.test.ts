import { describe, expect, it } from "vitest";
import { stampedMemo } from "./live-mover";

describe("a live move's memo", () => {
  it("carries the time it was sent, so a move proposed again is not an identical schedule, and stays within 100 bytes", () => {
    const at = new Date(1_796_418_960_500);
    expect(stampedMemo("catallaxy t13: 25 HBAR from the client into 0.0.4626930", at)).toBe("catallaxy t13: 25 HBAR from the client into 0.0.4626930 @1796418960");
    expect(stampedMemo("x".repeat(100), at)).toHaveLength(100);
    expect(stampedMemo("same move", at)).not.toBe(stampedMemo("same move", new Date(1_796_418_961_000)));
  });
});

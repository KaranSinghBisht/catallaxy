import { describe, expect, it } from "vitest";
import { MoneyError, formatHbar, hbar, portionBp, splitEvenly, toHbar } from "./money";

describe("money", () => {
  it("converts HBAR to tinybars exactly for the paper's amounts", () => {
    expect(hbar(0.5)).toBe(50_000_000);
    expect(hbar(0.1)).toBe(10_000_000);
    expect(hbar(0.01)).toBe(1_000_000);
    expect(hbar(0.96)).toBe(96_000_000);
    expect(toHbar(hbar(0.11))).toBe(0.11);
  });

  it("splits 0.96 HBAR over 3 with nothing left", () => {
    expect(splitEvenly(hbar(0.96), 3)).toEqual({ share: 32_000_000, remainder: 0 });
  });

  it("splits 1 HBAR over 3 and reports the tinybar left over", () => {
    expect(splitEvenly(hbar(1), 3)).toEqual({ share: 33_333_333, remainder: 1 });
  });

  it("rounds a negative split toward zero", () => {
    expect(splitEvenly(-hbar(1), 3)).toEqual({ share: -33_333_333, remainder: -1 });
  });

  it("takes a portion in basis points", () => {
    expect(portionBp(hbar(0.96), 5_000)).toBe(48_000_000);
    expect(portionBp(-hbar(1), 5_000)).toBe(-50_000_000);
    expect(portionBp(3, 5_000)).toBe(1);
  });

  it("rejects fractions of a tinybar and bad splits", () => {
    expect(() => splitEvenly(1.5, 2)).toThrow(MoneyError);
    expect(() => splitEvenly(10, 0)).toThrow(MoneyError);
    expect(() => hbar(Number.NaN)).toThrow(MoneyError);
  });

  it("formats HBAR without trailing zeros", () => {
    expect(formatHbar(32_000_000)).toBe("0.32");
    expect(formatHbar(-144_000_000)).toBe("-1.44");
    expect(formatHbar(33_333_333)).toBe("0.33333333");
    expect(formatHbar(0)).toBe("0");
  });
});

import { describe, expect, it } from "vitest";
import { accountUrl, formatHbar, formatMean, formatMeanOfJobs, formatScore, plural, prettyText, shortTransaction, transactionUrl } from "./format";

describe("formatHbar", () => {
  it("shows tinybars as HBAR with at least two decimals and no trailing noise", () => {
    expect(formatHbar(0)).toBe("0.00");
    expect(formatHbar(100_000_000)).toBe("1.00");
    expect(formatHbar(11_000_000)).toBe("0.11");
    expect(formatHbar(1)).toBe("0.00000001");
    expect(formatHbar(123_456_789)).toBe("1.23456789");
    expect(formatHbar(1_441_863_182_400)).toBe("14,418.631824");
  });
  it("marks losses with a minus sign and gains only when asked", () => {
    expect(formatHbar(-40_000_000)).toBe("−0.40");
    expect(formatHbar(40_000_000, { sign: true })).toBe("+0.40");
    expect(formatHbar(0, { sign: true })).toBe("0.00");
  });
});

describe("scores", () => {
  it.each([[5999, "0.59"], [6000, "0.60"], [9999, "0.99"], [2900, "0.29"]])("floors %i basis points and the corresponding mean", (bp, expected) => {
    expect(formatScore(bp)).toBe(expected);
    expect(formatMean(bp / 10_000)).toBe(expected);
  });
  it("keeps a mean just below a boundary below it", () => {
    expect(formatMean(0.5999999999999999)).toBe("0.59");
  });
  it("turns basis points into a score from 0 to 1", () => {
    expect(formatScore(10_000)).toBe("1.00");
    expect(formatScore(9_000)).toBe("0.90");
    expect(formatScore(0)).toBe("0.00");
  });
});

describe("links", () => {
  it("builds HashScan links for well-formed IDs only", () => {
    expect(accountUrl("testnet", "0.0.11719025")).toBe("https://hashscan.io/testnet/account/0.0.11719025");
    expect(accountUrl("testnet", "javascript:alert(1)")).toBeNull();
    expect(accountUrl("testnet", "0.0.1/../../x")).toBeNull();
  });
  it("rewrites a transaction ID in HashScan's form", () => {
    expect(transactionUrl("testnet", "0.0.11719025@1796348124.517458963")).toBe("https://hashscan.io/testnet/transaction/0.0.11719025-1796348124-517458963");
    expect(transactionUrl("testnet", "not a transaction")).toBeNull();
    expect(shortTransaction("0.0.11719025@1796348124.517458963")).toBe("11719025@1796348124");
  });
});

describe("text", () => {
  it("indents JSON and leaves other text alone", () => {
    expect(prettyText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettyText("<script>alert(1)</script>")).toBe("<script>alert(1)</script>");
    expect(prettyText({ b: 2 })).toBe('{\n  "b": 2\n}');
  });
  it("counts with the right noun", () => {
    expect(plural(1, "mind")).toBe("1 mind");
    expect(plural(2, "mind")).toBe("2 minds");
  });
});

it("prints a mean over many jobs to three decimals", () => {
  expect(formatMeanOfJobs(0.4471)).toBe("0.447");
  expect(formatMeanOfJobs(0.56)).toBe("0.560");
  expect(formatMeanOfJobs(1)).toBe("1.000");
});

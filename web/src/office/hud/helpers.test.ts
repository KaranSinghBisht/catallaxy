import { describe, expect, it } from "vitest";
import type { IndexEntry } from "../../data/schemas";
import { clock, decisionTone, familyName, hashscanTxUrl, hbar, middle } from "./format";
import { keyAction, speedKey, type KeyPress } from "./keys";
import { latestNamed, runChoices } from "./RunPicker";

describe("hud formatting", () => {
  it("shows tinybars as HBAR with two to four decimals", () => {
    expect(hbar(100_000_000)).toBe("1.00");
    expect(hbar(12_345_678)).toBe("0.1235");
    expect(hbar(-21_000_000)).toBe("−0.21");
    expect(hbar(5_000_000, { sign: true })).toBe("+0.05");
    expect(hbar(0, { sign: true })).toBe("0.00");
  });

  it("writes the replay clock as m:ss", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(61.9)).toBe("1:01");
    expect(clock(Number.NaN)).toBe("0:00");
  });

  it("links dashed and EVM transaction ids to HashScan on the run's network", () => {
    expect(hashscanTxUrl("testnet", "0.0.123-1700000000-000000001")).toBe("https://hashscan.io/testnet/transaction/0.0.123-1700000000-000000001");
    expect(hashscanTxUrl("testnet", `0x${"ab".repeat(32)}`)).toBe(`https://hashscan.io/testnet/transaction/0x${"ab".repeat(32)}`);
    expect(hashscanTxUrl("testnet", "0.0.11719087@1796444408.477519132")).toContain("https://hashscan.io/testnet/transaction/");
  });

  it("names families and decisions", () => {
    expect(familyName("B")).toBe("execution");
    expect(familyName("Z")).toBe("job");
    expect(decisionTone("approve")).toBe("good");
    expect(decisionTone("reject")).toBe("bad");
    expect(decisionTone("report")).toBe("neutral");
    expect(middle("0x5966b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6818e")).toBe("0x5966…818e");
  });
});

describe("the office's keys", () => {
  const press = (key: string, rest: Partial<KeyPress> = {}): KeyPress => ({ key, tag: "body", editable: false, modified: false, ...rest });

  it("plays, steps a job, sets speed, hides and closes", () => {
    expect(keyAction(press(" "))).toEqual({ kind: "toggle" });
    expect(keyAction(press("ArrowLeft"))).toEqual({ kind: "previous" });
    expect(keyAction(press("ArrowRight"))).toEqual({ kind: "next" });
    expect(keyAction(press("6"))).toEqual({ kind: "speed", speed: 16 });
    expect(keyAction(press("H"))).toEqual({ kind: "hide" });
    expect(keyAction(press("c"))).toEqual({ kind: "captions" });
    expect(keyAction(press("N"))).toEqual({ kind: "skip" });
    expect(keyAction(press("v"))).toEqual({ kind: "view" });
    expect(keyAction(press("Escape"))).toEqual({ kind: "close" });
    expect(speedKey(0.5)).toBe("1");
  });

  it("leaves typing, shortcuts and a focused button's Space alone", () => {
    expect(keyAction(press("h", { editable: true }))).toBeNull();
    expect(keyAction(press("ArrowRight", { modified: true }))).toBeNull();
    expect(keyAction(press(" ", { tag: "button" }))).toBeNull();
  });
});

describe("the run picker", () => {
  const entry = (name: string, model: string, jobsRun: number, ens?: string): IndexEntry =>
    ({ name, network: "testnet", model, jobsRun, minds: 12, dead: 0, heldout: [], ...(ens === undefined ? {} : { ens }) }) as IndexEntry;
  const index = [
    entry("pilot-4", "claude", 3),
    entry("run-1", "claude", 60, "run-1.catallaxy.eth"),
    entry("run-2", "claude", 63, "run-2.catallaxy.eth"),
    entry("run-3", "claude", 63),
    entry("sample-3", "scripted", 9),
  ];

  it("offers the full runs latest first, marks the named ones, then the pilot, and leaves the scripted test out", () => {
    expect(runChoices(index, "run-3")).toEqual([
      { name: "run-3", label: "run-3 · latest" },
      { name: "run-2", label: "run-2 · named on ENS" },
      { name: "run-1", label: "run-1 · named on ENS" },
      { name: "pilot-4", label: "pilot-4 · 3-job pilot with thoughts" },
    ]);
    expect(latestNamed(index)).toBe("run-2");
    expect(latestNamed(index.filter((run) => run.ens === undefined))).toBeNull();
  });

  it("keeps an open scripted run at the top", () => {
    expect(runChoices(index, "sample-3")[0]).toEqual({ name: "sample-3", label: "sample-3 · scripted test" });
  });
});

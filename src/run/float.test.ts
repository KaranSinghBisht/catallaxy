import { describe, expect, it } from "vitest";
import type { DeskJob } from "../desk/types";
import { hbar } from "../engine/money";
import { deskNeed, houseNeed, shortfalls } from "./float";

const job = (id: string, tradeHbar: number, live: boolean): DeskJob => ({
  id,
  family: "B",
  brief: "Swap some HBAR to the token at the best price.",
  token: "0.0.5449",
  tradeHbar,
  network: "testnet",
  snapshot: live ? null : { block: 10, timestamp: "1796347156.183295012" },
  rule: { maxSlippageBp: 100 },
});

describe("the float a run needs", () => {
  it("counts each live job's trade and a fee, and nothing for a recorded job", () => {
    expect(deskNeed([job("a", 1, true), job("b", 3, true), job("c", 2, false)])).toBe(hbar(1) + hbar(3) + 2 * hbar(2));
    expect(deskNeed([])).toBe(0);
  });

  it("counts only the schedule fees for a live guarded move: the move is the client's money", () => {
    const guarded: DeskJob = { ...job("f", 40, true), family: "F", kind: "pending", rule: { forbidKeys: [], maxFeeBp: null, minPoolHbar: 100, maxHolderPct: null } } as DeskJob;
    expect(deskNeed([guarded, job("b", 3, true)])).toBe(hbar(1) + hbar(3) + hbar(2));
  });

  it("counts both sides of a live liquidity job, the swap's fee and the addition's fees", () => {
    const provide: DeskJob = { ...job("g", 2, true), family: "G", rule: { forbidKeys: [], maxFeeBp: null, minPoolHbar: 100, maxHolderPct: null } } as DeskJob;
    expect(deskNeed([provide])).toBe(2 * hbar(2) + hbar(2) + hbar(3));
  });

  it("sends nothing when both accounts hold enough", () => {
    expect(shortfalls({ house: hbar(150), desk: hbar(40) }, hbar(30))).toEqual({ toHouse: 0, toDesk: 0 });
  });

  it("has the house pass the desk what it is short of", () => {
    expect(shortfalls({ house: hbar(150), desk: hbar(10) }, hbar(30))).toEqual({ toHouse: 0, toDesk: hbar(20) });
  });

  it("refills the house first when it cannot spare what the desk needs", () => {
    // The house would be left with less than its floor of 60 HBAR, so it is brought to 200 plus what it passes on.
    expect(shortfalls({ house: hbar(70), desk: hbar(10) }, hbar(110))).toEqual({ toHouse: hbar(200) + hbar(100) - hbar(70), toDesk: hbar(100) });
    expect(shortfalls({ house: hbar(20), desk: hbar(50) }, 0)).toEqual({ toHouse: hbar(180), toDesk: 0 });
  });

  it("asks the house to hold about 3 HBAR for each training job left", () => {
    expect(houseNeed(0)).toBe(hbar(60));
    expect(houseNeed(63)).toBe(hbar(189));
    // Run-2's start: the house held 95.5 HBAR after run-1, enough for the old floor but not for 63 jobs.
    expect(shortfalls({ house: hbar(95.5), desk: hbar(117) }, hbar(100), 63)).toEqual({ toHouse: hbar(200) - hbar(95.5), toDesk: 0 });
    expect(shortfalls({ house: hbar(95.5), desk: hbar(117) }, hbar(100), 10)).toEqual({ toHouse: 0, toDesk: 0 });
    expect(shortfalls({ house: hbar(10), desk: hbar(0) }, hbar(50), 80)).toEqual({ toHouse: hbar(240) + hbar(50) - hbar(10), toDesk: hbar(50) });
  });
});

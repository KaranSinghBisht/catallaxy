import { describe, expect, it } from "vitest";
import type { IndexEntry } from "../data/schemas";
import { namedTotals, totalsOf } from "./totals";

const entry = (name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({ name, network: "testnet", model: "claude", jobsRun: 63, minds: 24, dead: 127, heldout: [], ...over });

describe("the front page's figures", () => {
  it("adds up the runs the model played and leaves out pipeline tests and unplayed runs", () => {
    const entries = [entry("run-3", { ens: "run-3.catallaxy.eth" }), entry("run-4"), entry("sample-3", { model: "scripted", jobsRun: 9 }), entry("run-9", { jobsRun: 0 })];
    expect(totalsOf(entries)).toEqual({ runs: 2, jobs: 126, born: 302, bankrupt: 254 });
  });

  it("counts every mind, living and bankrupt, of the runs named on ENS, under the name they share", () => {
    const entries = [
      entry("run-1", { minds: 17, dead: 92, ens: "run-1.catallaxy.eth" }),
      entry("run-2", { minds: 19, dead: 130, ens: "run-2.catallaxy.eth" }),
      entry("run-3", { minds: 24, dead: 127, ens: "run-3.catallaxy.eth" }),
      entry("run-4"),
    ];
    expect(namedTotals(entries)).toEqual({ minds: 409, runs: 3, root: "catallaxy.eth" });
  });

  it("has no names to count when no run is named", () => {
    expect(namedTotals([entry("run-4")])).toEqual({ minds: 0, runs: 0, root: null });
  });
});

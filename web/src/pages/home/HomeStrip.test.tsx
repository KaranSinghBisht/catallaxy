import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { IndexEntry } from "../../data/schemas";
import { HomeStrip, totalsOf } from "./HomeStrip";

const entry = (name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({ name, network: "testnet", model: "claude", jobsRun: 63, minds: 24, dead: 127, heldout: [], ...over });

describe("the home page's strip of totals", () => {
  it("adds up the runs the model played and leaves out pipeline tests and unplayed runs", () => {
    const entries = [entry("run-3", { ens: "run-3.catallaxy.eth" }), entry("run-4"), entry("sample-3", { model: "scripted", jobsRun: 9 }), entry("run-9", { jobsRun: 0 })];
    expect(totalsOf(entries)).toEqual({ runs: 2, jobs: 126, born: 302, bankrupt: 254, named: 1 });
  });

  it("is not drawn when no run was played by the model", () => {
    expect(renderToStaticMarkup(<HomeStrip entries={[entry("sample-3", { model: "scripted" })]} />)).toBe("");
  });
});

import { expect, it } from "vitest";
import { displayOrder } from "./runOrder";
import type { IndexEntry } from "./schemas";

const entry = (name: string, model: string | null, network: IndexEntry["network"] = "testnet"): IndexEntry => ({
  name, network, model, jobsRun: 1, minds: 1, dead: 0, heldout: [],
});

it("lists model runs before scripted tests, mainnet first, and the latest run first", () => {
  const index = [entry("run-1", "claude"), entry("run-10", "claude"), entry("run-2", "claude"), entry("sample-3", "scripted"), entry("final-1", "claude", "mainnet")];
  expect(displayOrder(index).map((run) => run.name)).toEqual(["final-1", "run-10", "run-2", "run-1", "sample-3"]);
  expect(index.map((run) => run.name)).toEqual(["run-1", "run-10", "run-2", "sample-3", "final-1"]);
});

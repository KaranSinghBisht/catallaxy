import { describe, expect, it } from "vitest";
import { engineConfig } from "../engine/config";
import { hbar } from "../engine/money";
import { fakeLedger, fakeTopics } from "./fake";
import { renderVerification, table } from "./report";
import { playScenario, RUN } from "./testing";
import { verifyRun } from "./verify";

const source = { where: "fake chain", topics: { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" } };
const seeds = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];

describe("the replay's printout", () => {
  it("lines up columns", () => {
    expect(table(["a", "bb"], [["ccc", "d"]])).toEqual(["a    bb", "---  --", "ccc  d"]);
  });

  it("gives one row per job, the balances and the verdict", async () => {
    const config = engineConfig({ maxSteps: 2, minPopulation: 0, birthInterval: 0, rentInterval: 0 });
    const scenario = await playScenario({ config, seeds, scores: [9_800, 9_800], founding: true });
    const verification = await verifyRun({ run: RUN, topics: fakeTopics(scenario.chain.messages, RUN), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
    const text = renderVerification(verification, source).join("\n");
    expect(text).toContain('Replay of run "proof"');
    expect(text).toContain("Engine config: from the run's founding message.");
    expect(text).toMatch(/1 +t01 +train #1 +\d +0\.98 +final_answer +- +1\+0 .* ok/);
    expect(text).toMatch(/m01 +fake\.m01 +alive +[\d.]+ +[\d.]+ +ok/);
    expect(text).toContain("Result: 2 jobs replayed (2 training, 0 test); everything matches.");
  });
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { engineConfig } from "../engine/config";
import { hbar } from "../engine/money";
import { fakeLedger, fakeTopics } from "./fake";
import { describeBids, readReplaySummary, summariseReplay, writeReplaySummary } from "./summary";
import { playScenario, RUN } from "./testing";
import { verifyRun } from "./verify";

const seeds = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "d", terminal: false, bid: null },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];
const base = { maxSteps: 3, rent: hbar(0.2), rentInterval: 2, rentFreeJobs: 0, birthInterval: 3, birthsPerInterval: 2, minPopulation: 5, maxPopulation: 8 };

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "catallaxy-summary-"));
  folders.push(dir);
  return dir;
}

async function summaryOf(bidScheme: "max_plus_eps" | "fixed", founding: boolean) {
  const scenario = await playScenario({ config: engineConfig({ ...base, bidScheme }), seeds, scores: [0, 9_800, 9_800, 5_000], testAfter: 3, founding });
  const verification = await verifyRun({ run: RUN, topics: fakeTopics(scenario.chain.messages, RUN), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
  return { scenario, summary: summariseReplay(verification, "testnet") };
}

describe("a replay's summary", () => {
  it("names the bid rule the run's founding message carries, whatever the repo's default is", async () => {
    const { scenario, summary } = await summaryOf("fixed", true);
    expect(summary).toEqual({ format: 1, run: RUN, network: "testnet", configFrom: "founding message", bidScheme: "fixed", jobs: scenario.records.length, trainingJobs: 4, mismatches: 0 });
    expect((await summaryOf("max_plus_eps", true)).summary.bidScheme).toBe("max_plus_eps");
  });

  it("says so when the run has no founding message and the config is the repo's default", async () => {
    const { summary } = await summaryOf("max_plus_eps", false);
    expect(summary.configFrom).toBe("repo defaults");
  });

  it("is read back as written, is null when absent, and refuses a file that is something else", async () => {
    const dir = folder();
    const path = join(dir, "run", "replay.json");
    expect(readReplaySummary(path)).toBeNull();
    const { summary } = await summaryOf("fixed", true);
    writeReplaySummary(path, summary);
    expect(readReplaySummary(path)).toEqual(summary);
    writeFileSync(path, JSON.stringify({ format: 1, run: RUN }));
    expect(() => readReplaySummary(path)).toThrow(/is not a replay summary/);
    writeFileSync(path, "{half");
    expect(() => readReplaySummary(path)).toThrow(/is not valid JSON/);
  });

  it("describes each rule by where it comes from", () => {
    expect(describeBids("fixed")).toMatch(/released code/);
    expect(describeBids("max_plus_eps")).toMatch(/paper's text/);
  });
});

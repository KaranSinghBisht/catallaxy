import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { engineConfig } from "../engine/config";
import { hbar } from "../engine/money";
import { RunFiles } from "../run/files";
import { crossCheck, readRunFolder } from "./against";
import { fakeLedger, fakeTopics } from "./fake";
import { playScenario, RUN, type Scenario } from "./testing";
import { verifyRun } from "./verify";

const config = engineConfig({ maxSteps: 3, rent: hbar(0.2), rentInterval: 2, rentFreeJobs: 0, birthInterval: 3, birthsPerInterval: 2, minPopulation: 5, maxPopulation: 8 });
const seeds = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "d", terminal: false, bid: null },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** The run's private files, as the train and heldout commands write them. */
function writeRunFolder(scenario: Scenario): string {
  const dir = mkdtempSync(join(tmpdir(), "catallaxy-against-"));
  folders.push(dir);
  const files = new RunFiles(dir);
  for (const record of scenario.records) {
    if (record.mode === "train") files.saveJob("train", `${String(record.number).padStart(3, "0")}-${record.jobId}`, { record });
    else files.saveJob("heldout-gen0-r1", record.jobId, { record });
  }
  files.saveState(scenario.state);
  return dir;
}

async function replayOf(scenario: Scenario) {
  return verifyRun({ run: RUN, topics: fakeTopics(scenario.chain.messages, RUN), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
}

describe("--against the run's private files", () => {
  it("agrees with the public replay job by job, evidence hashes included", async () => {
    const scenario = await playScenario({ config, seeds, scores: [0, 9_800, 9_800, 5_000, 0, 9_800], testAfter: 4, founding: true });
    const { replay } = await replayOf(scenario);
    const checked = crossCheck(replay, readRunFolder(writeRunFolder(scenario)));
    expect(checked).toBe(scenario.records.length);
    expect(replay.findings.mismatches()).toEqual([]);
  });

  it("reports a private record that disagrees, at its job", async () => {
    const scenario = await playScenario({ config, seeds, scores: [0, 9_800, 9_800], founding: true });
    const dir = writeRunFolder(scenario);
    const path = join(dir, "train", "002-t02.json");
    const file = JSON.parse(readFileSync(path, "utf8")) as { record: { verdict: { scoreBp: number }; evidence: { output: string }[] } };
    file.record.verdict.scoreBp = 1_234;
    const first = file.record.evidence[0];
    if (first !== undefined) first.output = "edited";
    writeFileSync(path, JSON.stringify(file));
    const { replay } = await replayOf(scenario);
    crossCheck(replay, readRunFolder(dir));
    expect(replay.findings.mismatches().map((finding) => `${finding.job}: ${finding.text}`)).toEqual([
      "t02: the private record's score is 1234; the published score is 9800",
      "t02: the private evidence does not hash to the record's action hashes",
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { engineConfig } from "../engine/config";
import { hbar } from "../engine/money";
import { fakeLedger, fakeTopics, type TopicMessages } from "./fake";
import { playScenario, RUN, type Scenario } from "./testing";
import { verifyRun, type Verification } from "./verify";

/** Jobs that were opened and never closed, as a crash or a stop leaves them. */

const config = engineConfig({ maxSteps: 3, minPopulation: 0, birthInterval: 0, rentInterval: 0 });
const seeds = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "d", terminal: false, bid: null },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];

async function verify(scenario: Scenario, messages: TopicMessages): Promise<Verification> {
  return verifyRun({ run: RUN, topics: fakeTopics(messages, RUN), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
}

const texts = (verification: Verification, level: "mismatch" | "note"): string[] =>
  verification.replay.findings.items.filter((item) => item.level === level).map((item) => `${item.job ?? "run"}: ${item.text}`);

describe("a job with no result", () => {
  it("is passed over when it was opened again later: the abandoned attempt moved nothing", async () => {
    const scenario = await playScenario({ config, seeds, scores: [9_800, 9_800, 9_800], founding: true });
    const { jobs, steps } = scenario.chain.messages;
    const open = jobs.findIndex((message) => message.t === "job" && message.j === "t02");
    const firstStep = steps.findIndex((message) => message.j === "t02");
    const abandoned = steps[firstStep];
    if (open === -1 || abandoned === undefined) throw new Error("the scenario has no t02");
    // An earlier start opened t02, played its first step and stopped before settlement.
    const messages: TopicMessages = {
      ...scenario.chain.messages,
      jobs: [...jobs.slice(0, open), jobs[open] ?? {}, ...jobs.slice(open)],
      steps: [...steps.slice(0, firstStep), { ...abandoned, f: false }, ...steps.slice(firstStep)],
    };
    const verification = await verify(scenario, messages);
    expect(texts(verification, "mismatch")).toEqual([]);
    expect(texts(verification, "note")).toContain("t02: 1 earlier attempt(s) stopped before settlement and moved nothing; the last attempt is replayed");
    expect(verification.balances.every((row) => row.ok)).toBe(true);
  });

  it("stops the replay when later jobs follow it, because nobody can tell whether it settled", async () => {
    const scenario = await playScenario({ config, seeds, scores: [9_800, 9_800, 9_800], founding: true });
    const jobs = scenario.chain.messages.jobs.filter((message) => !(message.j === "t02" && (message.t === "result" || message.t === "rule")));
    const verification = await verify(scenario, { ...scenario.chain.messages, jobs });
    expect(verification.replay.stoppedAt).toBe("t02");
    expect(verification.replay.rows.map((row) => row.jobId)).toEqual(["t01"]);
    expect(verification.replay.skipped).toEqual(["t03"]);
    expect(texts(verification, "mismatch")).toEqual([
      "t02: opened with no result, and later jobs follow: the replay cannot tell whether it settled, so it stops following the money here",
    ]);
  });

  it("is reported as open when it is the last one", async () => {
    const scenario = await playScenario({ config, seeds, scores: [9_800, 9_800], founding: true });
    const jobs = scenario.chain.messages.jobs.filter((message) => !(message.j === "t02" && (message.t === "result" || message.t === "rule")));
    const verification = await verify(scenario, { ...scenario.chain.messages, jobs });
    expect(verification.replay.open).toEqual(["t02"]);
    expect(verification.replay.rows.map((row) => row.jobId)).toEqual(["t01"]);
    // t02 settled on the fake chain, so the balances now are past what the record shows.
    expect(texts(verification, "note")).toContain("t02: opened with no result yet: in progress, or stopped before it settled");
  });
});

import { describe, expect, it } from "vitest";
import { engineConfig } from "../engine/config";
import type { SeedMind } from "../engine/economy";
import { hbar } from "../engine/money";
import type { Topic } from "../engine/ports";
import { fakeLedger, fakeTopics, type TopicMessages } from "./fake";
import { playScenario, RUN, type Scenario } from "./testing";
import { verifyRun, type Verification } from "./verify";

/**
 * The proof: the real engine plays several jobs over the fake chain; the replay, reading only the
 * topic messages, reaches the chain's balances after every job. Then single changes to the record
 * are found at the job they touch.
 */

const config = engineConfig({
  maxSteps: 3,
  rent: hbar(0.2),
  rentInterval: 2,
  rentFreeJobs: 0,
  birthInterval: 3,
  birthsPerInterval: 2,
  minPopulation: 5,
  maxPopulation: 8,
});

const seeds: SeedMind[] = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "d", terminal: false, bid: null },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];

/** Job 1 fails with the reporter on the path: it goes bankrupt, the job is void and its role is refilled. */
const scores = [0, 9_800, 9_800, 5_000, 0, 9_800, 7_000, 9_800];

async function verify(scenario: Scenario, messages: TopicMessages = scenario.chain.messages): Promise<Verification> {
  return verifyRun({ run: RUN, topics: fakeTopics(messages, RUN), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
}

const mismatchText = (verification: Verification): string[] =>
  verification.replay.findings.mismatches().map((finding) => `${finding.job ?? "run"}: ${finding.text}`);

/** The first job, in the order played, with a mismatch. */
const firstBadJob = (verification: Verification): string | undefined =>
  verification.replay.rows.find((row) => verification.replay.findings.mismatches(row.jobId).length > 0)?.jobId;

/** A copy of the messages with one changed by `change`, or dropped if it returns null. */
function tampered(messages: TopicMessages, topic: Topic, pick: (message: Readonly<Record<string, unknown>>) => boolean, change: (message: Record<string, unknown>) => Record<string, unknown> | null): TopicMessages {
  const index = messages[topic].findIndex(pick);
  if (index === -1) throw new Error(`no ${topic} message to tamper with`);
  const copy = messages[topic].map((message) => ({ ...message }));
  const changed = change(copy[index] ?? {});
  if (changed === null) copy.splice(index, 1);
  else copy[index] = changed;
  return { ...messages, [topic]: copy };
}

describe("a replay from the topics alone", () => {
  it("reaches the chain's balances after every job", async () => {
    const scenario = await playScenario({ config, seeds, scores, testAfter: 4, founding: true });
    const verification = await verify(scenario);

    expect(mismatchText(verification)).toEqual([]);
    const { rows } = verification.replay;
    expect(rows.map((row) => row.jobId)).toEqual(scenario.snapshots.map((snapshot) => snapshot.jobId));
    for (const [index, row] of rows.entries()) expect({ jobId: row.jobId, ...row.ledger }).toEqual({ jobId: row.jobId, ...scenario.snapshots[index]?.balances });
    expect(verification.balances.length).toBeGreaterThan(0);
    expect(verification.balances.every((balance) => balance.ok)).toBe(true);
    expect(verification.rules.filter((rule) => !rule.jobId.endsWith("-r1")).every((rule) => rule.commitment === "kept" && rule.file === "same")).toBe(true);
    expect(verification.replay.configFrom).toBe("founding message");
  });

  it("covers paid and void jobs, deaths by job and by rent, every kind of birth, and a test job", async () => {
    const { records } = await playScenario({ config, seeds, scores, testAfter: 4, founding: true });
    const train = records.filter((record) => record.mode === "train");
    const reasons = new Set(train.flatMap((record) => record.births.map((birth) => birth.reason)));
    expect(train.some((record) => !record.void && record.settlement.length > 0)).toBe(true);
    expect(train.some((record) => record.void && record.deaths.length > 0 && record.births.some((birth) => birth.reason === "role_refill"))).toBe(true);
    expect(train.some((record) => record.rent.length > 0 && record.deaths.some((death) => death.cause === "rent"))).toBe(true);
    expect([...reasons].sort()).toEqual(["bankruptcy", "min_population", "periodic", "role_refill"]);
    expect(records.some((record) => record.mode === "test" && record.steps.length > 0)).toBe(true);
  });

  it("falls back to the default config when a run has no founding message, and says so", async () => {
    const repoFounders: SeedMind[] = ["powers", "depth", "holders", "swap", "reporter", "reporter"].map((role) => ({ role, genome: "g", terminal: role === "reporter" }));
    const scenario = await playScenario({ config: engineConfig(), seeds: repoFounders, scores: [9_800, 0, 9_800, 6_000, 9_800, 2_000, 9_800, 9_800, 9_800], founding: false });
    const verification = await verify(scenario);

    expect(mismatchText(verification)).toEqual([]);
    expect(verification.replay.configFrom).toBe("repo defaults");
    expect(verification.replay.findings.items.some((item) => item.level === "note" && item.text.includes("no founding message"))).toBe(true);
    // Without the founding message the house's float is unknown, so only the minds are compared.
    const minds = (ledger: Readonly<Record<string, number>> | undefined) => Object.fromEntries(Object.entries(ledger ?? {}).filter(([account]) => account !== "house"));
    for (const [index, row] of verification.replay.rows.entries()) expect(minds(row.ledger)).toEqual(minds(scenario.snapshots[index]?.balances));
    expect(verification.replay.rows).toHaveLength(9);
  });

  it("ignores other runs' messages on the same topics", async () => {
    const scenario = await playScenario({ config, seeds, scores: scores.slice(0, 3), founding: true });
    const other = await playScenario({ config, seeds, scores: [9_800], founding: true });
    const tag = (messages: TopicMessages, run: string): TopicMessages =>
      ({ jobs: messages.jobs.map((m) => ({ ...m, run })), steps: messages.steps.map((m) => ({ ...m, run })), lineage: messages.lineage.map((m) => ({ ...m, run })) });
    const ours = tag(scenario.chain.messages, RUN);
    const theirs = tag(other.chain.messages, "other");
    const mixed: TopicMessages = { jobs: [...theirs.jobs, ...ours.jobs], steps: [...ours.steps, ...theirs.steps], lineage: [...theirs.lineage, ...ours.lineage] };
    const verification = await verifyRun({ run: RUN, topics: fakeTopics(mixed, null), chain: fakeLedger(scenario.chain), defaults: engineConfig(), jobFiles: scenario.jobFiles });
    expect(mismatchText(verification)).toEqual([]);
    expect(verification.replay.rows).toHaveLength(3);
  });
});

describe("a tampered record", () => {
  const thirdJob = "t03";

  it("is caught at the job whose bid was changed", async () => {
    const scenario = await playScenario({ config, seeds, scores, testAfter: 4, founding: true });
    const messages = tampered(scenario.chain.messages, "steps", (m) => m.j === thirdJob && m.s === 2, (m) => {
      const winner = String(m.w);
      const bids = { ...(m.b as Record<string, number>) };
      bids[winner] = (bids[winner] ?? 0) + hbar(1);
      return { ...m, b: bids, x: bids[winner] };
    });
    const verification = await verify(scenario, messages);
    expect(firstBadJob(verification)).toBe(thirdJob);
    expect(mismatchText(verification).join("\n")).toMatch(/t03: step 2: m\d+ bid .* the bid rule gives/);
    expect(mismatchText(verification).join("\n")).toMatch(/t03: transaction fake-tx-\d+: .* moved/);
  });

  it("is caught at the job whose score was changed", async () => {
    const scenario = await playScenario({ config, seeds, scores, testAfter: 4, founding: true });
    const messages = tampered(scenario.chain.messages, "jobs", (m) => m.t === "result" && m.j === thirdJob, (m) => ({ ...m, s: 2_000 }));
    const verification = await verify(scenario, messages);
    expect(firstBadJob(verification)).toBe(thirdJob);
    expect(mismatchText(verification).join("\n")).toMatch(/t03: transaction fake-tx-\d+: .* the replay derives/);
  });

  it("is caught at the job whose step message was dropped", async () => {
    const scenario = await playScenario({ config, seeds, scores, testAfter: 4, founding: true });
    expect(scenario.records.find((record) => record.jobId === thirdJob)?.steps.length).toBeGreaterThan(1);
    const messages = tampered(scenario.chain.messages, "steps", (m) => m.j === thirdJob && m.s === 1, () => null);
    const verification = await verify(scenario, messages);
    expect(firstBadJob(verification)).toBe(thirdJob);
    expect(mismatchText(verification)).toContain("t03: step 1 has no message (the next one is step 2)");
  });

  it("is caught when a revealed rule does not match its commitment", async () => {
    const scenario = await playScenario({ config, seeds, scores: scores.slice(0, 3), founding: true });
    const messages = tampered(scenario.chain.messages, "jobs", (m) => m.t === "rule" && m.j === "t02", (m) => ({ ...m, salt: "00".repeat(16) }));
    const verification = await verify(scenario, messages);
    expect(mismatchText(verification)).toEqual(["t02: the revealed rule and salt do not hash to the commitment in jobs #5"]);
    expect(verification.rules.find((rule) => rule.jobId === "t02")?.commitment).toBe("broken");
  });
});

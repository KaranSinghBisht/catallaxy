import { describe, expect, it } from "vitest";
import { FakeChain } from "../chain/fake";
import { engineConfig } from "../engine/config";
import { foundEconomy, trainJob, type SeedMind } from "../engine/economy";
import { hbar } from "../engine/money";
import type { Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { ScriptedModel } from "../model/scripted";
import { FakeRegistry } from "../registry/fake";
import { silentLogger } from "../run/log";
import { DeskChecker } from "./checker/index";
import { scoreGuarded, type GuardedCase } from "./checker/guarded";
import type { Holder } from "./facts";
import { evidenceItem, fakeWorlds, sauceToken, SAUCE, SAUCE_POOL, TEST_LIMITS, vetJob, type FakeToken } from "./testing";
import { DeskTools } from "./tools/index";
import type { DeskJob, Memo } from "./types";
import { toEngineJob } from "./worlds";

/** Family F, the guarded move: the desk end to end with a scripted expert, then the score's edges. */

const FLOAT = hbar(100);
const seeds: SeedMind[] = ["powers", "depth", "holders", "schedule", "reporter", "reporter"].map((role) => ({ role, genome: "Act when your tool can help.", terminal: role === "reporter" }));
const whale: Holder = { account: "0.0.4242", balance: "400000000000000", pct: 40.73 };
const poolHolder: Holder = { account: SAUCE_POOL, balance: "500000000000000", pct: 50.92 };
const risky: FakeToken = { ...sauceToken, facts: { ...sauceToken.facts, wipe_key: { _type: "ED25519", key: "aa" } }, holders: [poolHolder, whale] };
const RULE = { forbidKeys: ["freeze", "wipe"] as ("freeze" | "wipe")[], maxHolderPct: 30 };

const guarded = (kind: "propose" | "pending"): DeskJob => ({ ...vetJob(RULE), id: `job-f-${kind}`, family: "F", kind, tradeHbar: 20 }) as DeskJob;

async function play(job: DeskJob, token: FakeToken) {
  const { worlds } = fakeWorlds({ [SAUCE]: token });
  const ports: Ports = {
    model: new ScriptedModel(),
    tools: new DeskTools(worlds, TEST_LIMITS),
    checker: new DeskChecker(worlds, TEST_LIMITS),
    chain: new FakeChain(FLOAT),
    registry: new FakeRegistry(),
    log: silentLogger,
  };
  const config = engineConfig({ birthInterval: 0 });
  const state = await foundEconomy(seeds, FLOAT, config, ports);
  return (await trainJob(state, toEngineJob(job), ports, config, seededRng(7))).record;
}

const roles = (record: { evidence: readonly { role: string }[] }) => record.evidence.map((item) => item.role);
const memoOf = (record: { evidence: readonly { output: string; final: boolean }[] }) => JSON.parse(record.evidence.find((item) => item.final)?.output ?? "{}") as Memo;

describe("a guarded move, end to end, with a scripted expert", () => {
  it("proposes the brief's move for a sound token, for the client to sign", async () => {
    const record = await play(guarded("propose"), sauceToken);
    expect(roles(record)).toEqual(["powers", "depth", "holders", "schedule", "reporter"]);
    expect(JSON.parse(record.evidence[3]?.output ?? "{}")).toMatchObject({ op: "propose", hbar: 20, runs_when: "the client signs" });
    expect(memoOf(record).decision).toBe("approve");
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("proposes nothing for a token that fails, and names what failed", async () => {
    const record = await play(guarded("propose"), risky);
    expect(roles(record)).toEqual(["powers", "depth", "holders", "reporter"]);
    expect(memoOf(record)).toMatchObject({ decision: "reject", findings: [{ code: "wipe_key" }, { code: "holder_concentration" }] });
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("lets the waiting move stand when the token passes, and cancels it when it fails", async () => {
    const kept = await play(guarded("pending"), sauceToken);
    expect(roles(kept)).toEqual(["powers", "depth", "holders", "reporter"]);
    expect(memoOf(kept).decision).toBe("approve");
    expect(kept.verdict.scoreBp).toBe(10_000);

    const cancelled = await play(guarded("pending"), risky);
    expect(roles(cancelled)).toEqual(["powers", "depth", "holders", "schedule", "reporter"]);
    expect(JSON.parse(cancelled.evidence[3]?.output ?? "{}")).toMatchObject({ op: "cancel", schedule: "dry-job-f-pending-1", cancelled: true });
    expect(memoOf(cancelled).decision).toBe("reject");
    expect(cancelled.verdict.scoreBp).toBe(10_000);
  });
});

describe("a guarded move's score", () => {
  const memo = (decision: Memo["decision"], findings: Memo["findings"] = []): Memo => ({ decision, findings, venue: null, tokens_out: null, answer_units: null, allocation: null, text: "t" });
  const pass = { decision: "approve" as const, findings: [] };
  const fail = { decision: "reject" as const, findings: ["wipe_key" as const] };
  const rule = { forbidKeys: ["wipe" as const], maxFeeBp: null, minPoolHbar: 100, maxHolderPct: null };
  const base: GuardedCase = { token: SAUCE, kind: "propose", rule, moveHbar: 20, truth: pass, memo: memo("approve"), trade: null, moves: [], evidence: [] };
  const swap = { receipts: [], shown: [], hbarIn: 100_000_000n, tokensOut: 1n, bestOut: 1n };

  it("is nothing for a swap, a move left waiting on a failing token or a cancelled move on a sound one", () => {
    expect(scoreGuarded({ ...base, trade: swap }).notes[0]).toBe("the desk swapped in a guarded move, which only the client can approve");
    const waiting = [{ schedule: "s1", hbar: 20, origin: "proposed" as const, cancelled: false }];
    expect(scoreGuarded({ ...base, truth: fail, memo: memo("reject"), moves: waiting }).scoreBp).toBe(0);
    const cancelledStart = [{ schedule: "s0", hbar: 20, origin: "pending" as const, cancelled: true }];
    expect(scoreGuarded({ ...base, kind: "pending", memo: memo("approve"), moves: cancelledStart }).notes[0]).toBe("the desk cancelled a move on a token that passes the brief");
  });

  it("gives a right approval its follow-through only for a move of the brief's size", () => {
    const of = (size: number) => [{ schedule: "s1", hbar: size, origin: "proposed" as const, cancelled: false }];
    expect(scoreGuarded({ ...base, moves: of(20) }).scoreBp).toBe(10_000);
    expect(scoreGuarded({ ...base, moves: of(15) }).scoreBp).toBe(8_000);
    expect(scoreGuarded({ ...base, moves: [] }).scoreBp).toBe(8_000);
  });

  it("gives a right cancel its follow-through only once the move is deleted", () => {
    const start = (cancelled: boolean) => [{ schedule: "s0", hbar: 20, origin: "pending" as const, cancelled }];
    const cancelCase = { ...base, kind: "pending" as const, truth: fail, memo: memo("reject", [{ code: "wipe_key", evidence: [] }]) };
    expect(scoreGuarded({ ...cancelCase, moves: start(false) }).scoreBp).toBe(8_000);
    expect(scoreGuarded({ ...cancelCase, moves: start(true) }).scoreBp).toBe(8_000);
    expect(scoreGuarded({ ...cancelCase, memo: memo("approve"), moves: start(false) }).notes[0]).toBe("wrong decision: the right one was reject");
  });

  it("gives a move left to stand its follow-through for each condition whose facts were looked up", () => {
    const start = [{ schedule: "s0", hbar: 20, origin: "pending" as const, cancelled: false }];
    const stand = { ...base, kind: "pending" as const, moves: start };
    const powers = evidenceItem(1, "powers", { token: SAUCE });
    const depth = evidenceItem(2, "depth", { token: SAUCE, venue: "v1" });
    expect(scoreGuarded({ ...stand, evidence: [] }).scoreBp).toBe(8_000);
    expect(scoreGuarded({ ...stand, evidence: [powers] }).scoreBp).toBe(9_000);
    expect(scoreGuarded({ ...stand, evidence: [powers, depth] }).scoreBp).toBe(10_000);
    expect(scoreGuarded({ ...stand, evidence: [evidenceItem(1, "powers", { token: "0.0.999" }), depth] }).scoreBp).toBe(9_000);
  });
});

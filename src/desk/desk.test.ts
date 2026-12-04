import { describe, expect, it } from "vitest";
import { FakeChain } from "../chain/fake";
import { engineConfig } from "../engine/config";
import { foundEconomy, testJob, trainJob, type SeedMind } from "../engine/economy";
import { balanceOf, totalMoney } from "../engine/ledger";
import { hbar } from "../engine/money";
import type { Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { ScriptedModel } from "../model/scripted";
import { FakeRegistry } from "../registry/fake";
import { silentLogger } from "../run/log";
import { DeskChecker } from "./checker/index";
import type { Holder } from "./facts";
import { executionJob, fakeWorlds, SAUCE, SAUCE_POOL, sauceToken, TEST_LIMITS, vetJob, type FakeToken, capacityJob, reviewJob } from "./testing";
import { DeskTools } from "./tools/index";
import type { DeskJob } from "./types";
import { toEngineJob } from "./worlds";
import { sellCapacity } from "./checker/capacity";

/** The whole pipeline with a scripted expert in place of the model: engine, tools, checker, chain. */

const FLOAT = hbar(100);
const seeds: SeedMind[] = ["powers", "depth", "holders", "swap", "calc", "history", "reporter", "reporter"].map((role) => ({
  role,
  genome: "scripted",
  terminal: role === "reporter",
}));
const whale: Holder = { account: "0.0.4242", balance: "400000000000000", pct: 40.73 };
const pool: Holder = { account: SAUCE_POOL, balance: "500000000000000", pct: 50.92 };
const risky: FakeToken = {
  ...sauceToken,
  facts: { ...sauceToken.facts, wipe_key: { _type: "ED25519", key: "aa" } },
  holders: [pool, whale],
};

async function desk(token: FakeToken = sauceToken) {
  const { worlds } = fakeWorlds({ [SAUCE]: token });
  const chain = new FakeChain(FLOAT);
  const ports: Ports = {
    model: new ScriptedModel(),
    tools: new DeskTools(worlds, TEST_LIMITS),
    checker: new DeskChecker(worlds, TEST_LIMITS),
    chain,
    registry: new FakeRegistry(),
    log: silentLogger,
  };
  const config = engineConfig({ birthInterval: 0 });
  const state = await foundEconomy(seeds, FLOAT, config, ports);
  const train = (job: DeskJob) => trainJob(state, toEngineJob(job), ports, config, seededRng(7));
  return { state, ports, config, chain, train };
}

const roles = (record: { evidence: readonly { role: string }[] }) => record.evidence.map((item) => item.role);

describe("the desk, end to end, with a scripted expert", () => {
  it("vets a sound token, buys it at the better venue and scores in full", async () => {
    const { train, chain } = await desk();
    const job = vetJob({ forbidKeys: ["freeze", "wipe"], maxFeeBp: 100, minPoolHbar: 5_000, maxHolderPct: 20 });
    const { state, record } = await train(job);

    expect(roles(record)).toEqual(["powers", "depth", "depth", "holders", "swap", "reporter"]);
    expect(record.evidence.every((item) => item.ok)).toBe(true);
    expect(record.end).toBe("final_answer");
    expect(record.verdict.scoreBp).toBe(10_000);
    expect(record.void).toBe(false);
    expect(JSON.parse(record.evidence[4]?.output ?? "{}")).toMatchObject({ venue: "v1", tokens_out: "113370078" });
    // Every mind that acted is richer than it started (the second reporter won the tie); the idle ones are not.
    for (const id of ["m01", "m02", "m03", "m04", "m08"]) expect(balanceOf(state.ledger, id)).toBeGreaterThan(hbar(0.5));
    for (const id of ["m05", "m06", "m07"]) expect(balanceOf(state.ledger, id)).toBe(hbar(0.5));
    expect(Object.fromEntries(chain.balances)).toEqual({ ...state.ledger });
    expect(totalMoney(state.ledger)).toBe(FLOAT);
  });

  it("refuses a risky token without buying, citing the evidence for each problem", async () => {
    const { train } = await desk(risky);
    const { record } = await train(vetJob({ forbidKeys: ["freeze", "wipe"], maxHolderPct: 30 }));

    expect(roles(record)).toEqual(["powers", "depth", "depth", "holders", "reporter"]);
    expect(JSON.parse(record.evidence[4]?.output ?? "{}")).toMatchObject({
      decision: "reject",
      findings: [{ code: "wipe_key", evidence: [1] }, { code: "holder_concentration", evidence: [4] }],
      venue: null,
    });
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("skips the holders tool when the brief sets no holder limit", async () => {
    const { train } = await desk();
    const { record } = await train(vetJob({ forbidKeys: ["wipe"] }));
    expect(roles(record)).toEqual(["powers", "depth", "depth", "swap", "reporter"]);
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("executes a swap at the better venue within the brief's slippage", async () => {
    const { train } = await desk();
    const { record } = await train(executionJob(100));
    expect(roles(record)).toEqual(["depth", "depth", "swap", "reporter"]);
    expect(record.verdict).toMatchObject({ scoreBp: 10_000 });
  });

  it("uses the other venue when it is the better one", async () => {
    const flipped: FakeToken = { ...sauceToken, perHbar: { v1: 48_000_000, v2: 56_000_000 } };
    const { train } = await desk(flipped);
    const { record } = await train(executionJob(100));
    expect(JSON.parse(record.evidence[2]?.output ?? "{}")).toMatchObject({ venue: "v2" });
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("answers a depth question from the pool's reserves without trading", async () => {
    const { train } = await desk();
    const job = capacityJob(200);
    const { record } = await train(job);
    expect(roles(record)).toEqual(["depth", "calc", "reporter"]);
    const memo = JSON.parse(record.evidence[2]?.output ?? "{}");
    expect(memo).toMatchObject({ decision: "report", answer_units: String(sellCapacity(BigInt(sauceToken.pool.tokenUnits), 200)) });
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("reviews a position from the pool's history and the sale's price impact, without trading", async () => {
    // Since the purchase the pool's HBAR halved: price and HBAR both down 50%.
    const { train } = await desk({ ...sauceToken, past: { ...sauceToken.pool, hbarTinybars: "15092083333764" } });
    const { record } = await train(reviewJob({ exitDropPct: 60, reduceDrainPct: 40, reduceImpactPct: 5 }));
    expect(roles(record)).toEqual(["history", "calc", "reporter"]);
    expect(JSON.parse(record.evidence[2]?.output ?? "{}")).toMatchObject({ decision: "reduce", findings: [{ code: "liquidity_drain", evidence: [1] }] });
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("plays a held-out job without moving money", async () => {
    const { state, ports, config, chain } = await desk();
    const record = await testJob(state, toEngineJob(executionJob(100)), ports, config);
    expect(record.verdict.scoreBp).toBe(10_000);
    expect(chain.transfers).toEqual([]);
    expect(record.wealth).toEqual(state.ledger);
  });
});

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
import { dryScheduleOps, openMover } from "./mover";
import { fakeWorlds, TEST_LIMITS, vetJob } from "./testing";
import { DOVU, PLACE_TOKENS, placeJob, POOLS, SAUCE_MAINNET, USDC, WHBAR, YIELDS } from "./testing-place";
import { DeskTools } from "./tools/index";
import { yields } from "./tools/yields";
import { DryProvider } from "./provider";
import { DryTrader } from "./trader";
import type { DeskJob } from "./types";
import { toEngineJob } from "./worlds";

/** Family C through the whole pipeline, with a scripted expert in place of the model. */

const FLOAT = hbar(100);
const seeds: SeedMind[] = ["powers", "depth", "holders", "swap", "calc", "history", "yields", "reporter", "reporter"].map((role) => ({
  role,
  genome: "scripted",
  terminal: role === "reporter",
}));

async function desk() {
  const { worlds } = fakeWorlds(PLACE_TOKENS, YIELDS);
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
  return (job: DeskJob) => trainJob(state, toEngineJob(job), ports, config, seededRng(7));
}

describe("the yields tool", () => {
  const { facts } = fakeWorlds(PLACE_TOKENS, YIELDS);
  const context = (job: DeskJob) => ({ job, facts, trader: new DryTrader(facts), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts), limits: TEST_LIMITS, evidence: [] });

  it("lists the job's pools with their figures on its date, highest first as asked", async () => {
    const result = await yields.run({ sort_by: "fees" }, context(placeJob()));
    expect(result.ok).toBe(true);
    const rows = JSON.parse(result.output).pools as { symbol: string; tokens: string[]; fees_pct: number; exposure: string }[];
    expect(rows.map((row) => row.symbol)).toEqual(["USDC", "HBAR-DOVU", "USDC-HBAR", "SAUCE-HBAR"]);
    expect(rows[1]).toMatchObject({ tokens: [WHBAR, DOVU], fees_pct: 8.44, exposure: "multi" });
  });

  it("refuses a job that lists no pools", async () => {
    const result = await yields.run({ sort_by: "apy" }, context(vetJob()));
    expect(result).toMatchObject({ ok: false, output: JSON.stringify({ error: "this job lists no yield pools" }) });
  });
});

describe("a placement, end to end, with a scripted expert", () => {
  it("lists the yields, checks the tokens the plan would hold for freeze keys, and files the best plan", async () => {
    const train = await desk();
    const { record } = await train(placeJob({ noFreeze: true, maxPoolPct: 50 }));
    expect(record.evidence.map((item) => item.role)).toEqual(["yields", "powers", "powers", "powers", "powers", "reporter"]);
    expect(record.evidence.slice(1, 5).map((item) => (item.input as { token: string }).token)).toEqual([USDC, WHBAR, DOVU, SAUCE_MAINNET]);
    const memo = JSON.parse(record.evidence[5]?.output ?? "{}");
    expect(memo).toMatchObject({
      decision: "place",
      allocation: [
        { pool: POOLS.hbarDovu.pool, pct: 50, evidence: [1] },
        { pool: POOLS.sauceHbar.pool, pct: 50, evidence: [1] },
      ],
    });
    expect(record.verdict.scoreBp).toBe(10_000);
  });
});

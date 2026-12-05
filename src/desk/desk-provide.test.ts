import { describe, expect, it } from "vitest";
import { FakeChain } from "../chain/fake";
import { engineConfig } from "../engine/config";
import { foundEconomy, trainJob, type SeedMind } from "../engine/economy";
import { hbar } from "../engine/money";
import type { Evidence, Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { ScriptedModel } from "../model/scripted";
import { FakeRegistry } from "../registry/fake";
import { silentLogger } from "../run/log";
import { DeskChecker } from "./checker/index";
import { additionBp, scoreProvide } from "./checker/provide";
import type { Holder } from "./facts";
import { dryScheduleOps, openMover } from "./mover";
import { DryProvider, planAddition, ProvideFailed } from "./provider";
import { evidenceItem, fakeWorlds, sauceToken, SAUCE, SAUCE_POOL, TEST_LIMITS, vetJob, type FakeToken } from "./testing";
import { DeskTools } from "./tools/index";
import { liquidity } from "./tools/liquidity";
import { SIMULATED } from "./tools/tool";
import { DryTrader } from "./trader";
import type { DeskJob, Memo, ProvisionReceipt } from "./types";
import { toEngineJob } from "./worlds";

/** Family G, providing liquidity: the pool's arithmetic, the tool's limits, the desk end to end, the score's edges. */

const FLOAT = hbar(100);
const seeds: SeedMind[] = ["powers", "depth", "holders", "swap", "liquidity", "reporter", "reporter"].map((role) => ({ role, genome: "Act when your tool can help.", terminal: role === "reporter" }));
const whale: Holder = { account: "0.0.4242", balance: "400000000000000", pct: 40.73 };
const poolHolder: Holder = { account: SAUCE_POOL, balance: "500000000000000", pct: 50.92 };
const risky: FakeToken = { ...sauceToken, facts: { ...sauceToken.facts, wipe_key: { _type: "ED25519", key: "aa" } }, holders: [poolHolder, whale] };
const RULE = { forbidKeys: ["freeze", "wipe"] as ("freeze" | "wipe")[], maxHolderPct: 30 };
const provideJob = (): DeskJob => ({ ...vetJob(RULE), id: "job-g", family: "G" }) as DeskJob;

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

describe("an addition at a pool's ratio", () => {
  const ratio = { hbarTinybars: 1_000n, tokenUnits: 500n };

  it("takes every token and the HBAR that matches them when the tokens are short", () => {
    expect(planAddition(ratio, 200n, 99n)).toEqual({ tinybars: 198n, tokenUnits: 99n });
    expect(planAddition(ratio, 200n, 60n)).toEqual({ tinybars: 120n, tokenUnits: 60n });
  });

  it("takes all the HBAR and the tokens that match it when the HBAR is short, leaving the rest with the desk", () => {
    expect(planAddition(ratio, 200n, 101n)).toEqual({ tinybars: 200n, tokenUnits: 100n });
    expect(planAddition(ratio, 200n, 150n)).toEqual({ tinybars: 200n, tokenUnits: 100n });
  });

  it("refuses an empty pool or an empty side", () => {
    expect(() => planAddition({ hbarTinybars: 0n, tokenUnits: 5n }, 1n, 1n)).toThrow("the pool is empty");
    expect(() => planAddition(ratio, 0n, 1n)).toThrow(ProvideFailed);
  });
});

describe("the liquidity tool", () => {
  const { facts } = fakeWorlds({ [SAUCE]: sauceToken });
  const context = (job: DeskJob, evidence: readonly Evidence[] = []) => ({ job, facts, trader: new DryTrader(facts), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts), limits: TEST_LIMITS, evidence });
  const bought = evidenceItem(1, "swap", { token: SAUCE, venue: "v1", hbar_in_tinybars: "200000000", min_tokens_out: "1", tokens_out: "113370078", quotes: { v1: "113370078", v2: null }, transaction: null });
  const refusal = (reason: string) => ({ ok: false, output: JSON.stringify({ error: reason }) });

  it("adds what the job bought, at the pool's ratio, and shows the pool", async () => {
    const shown = await liquidity.run({ op: "show", hbar: 2 }, context(provideJob(), [bought]));
    expect(JSON.parse(shown.output)).toMatchObject({ op: "show", pool_hbar_tinybars: "7546041666882", bought_this_job: "113370078", token_units_matching_hbar: "113715719" });
    const added = await liquidity.run({ op: "add", hbar: 2 }, context(provideJob(), [bought]));
    expect(added.ok).toBe(true);
    expect(JSON.parse(added.output)).toEqual({ op: "add", token: SAUCE, hbar_in_tinybars: "199392095", tokens_in: "113370078", tokens_kept: "0", lp_units: null, transaction: null, note: SIMULATED });
    const more = evidenceItem(1, "swap", { token: SAUCE, venue: "v2", hbar_in_tinybars: "200000000", min_tokens_out: "1", tokens_out: "120000000", quotes: { v1: "113370078", v2: "120000000" }, transaction: null });
    const kept = await liquidity.run({ op: "add", hbar: 2 }, context(provideJob(), [more]));
    expect(JSON.parse(kept.output)).toMatchObject({ hbar_in_tinybars: "200000000", tokens_in: "113715719", tokens_kept: "6284281" });
  });

  it("refuses outside a liquidity job, before a purchase, twice in a job, and above the limits", async () => {
    expect(await liquidity.run({ op: "add", hbar: 2 }, context(vetJob(), [bought]))).toMatchObject(refusal("this job does not ask for liquidity"));
    expect(await liquidity.run({ op: "add", hbar: 2 }, context(provideJob()))).toMatchObject(refusal(`the desk has bought none of ${SAUCE} in this job: buy it first with the swap tool`));
    expect(await liquidity.run({ op: "add", hbar: 3 }, context(provideJob(), [bought]))).toMatchObject(refusal("this job puts at most 2 HBAR into the pool"));
    expect(await liquidity.run({ op: "add", hbar: 6 }, context({ ...provideJob(), tradeHbar: 10 } as DeskJob, [bought]))).toMatchObject(refusal("one action may spend at most 5 HBAR"));
    expect(await liquidity.run({ op: "add", hbar: null }, context(provideJob(), [bought]))).toMatchObject(refusal("add needs hbar: the HBAR side of the addition, in HBAR"));
    const done = evidenceItem(2, "liquidity", { op: "add", token: SAUCE, hbar_in_tinybars: "199392095", tokens_in: "113370078", tokens_kept: "0", lp_units: null, transaction: null });
    expect(await liquidity.run({ op: "add", hbar: 2 }, context(provideJob(), [bought, done]))).toMatchObject(refusal("liquidity was already added in this job"));
  });
});

describe("providing liquidity, end to end, with a scripted expert", () => {
  it("buys a sound token and adds it with the same HBAR to its V1 pool", async () => {
    const record = await play(provideJob(), sauceToken);
    expect(roles(record)).toEqual(["powers", "depth", "depth", "holders", "swap", "liquidity", "reporter"]);
    expect(JSON.parse(record.evidence[5]?.output ?? "{}")).toMatchObject({ op: "add", tokens_in: "113370078" });
    expect(memoOf(record).decision).toBe("approve");
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("buys nothing for a token that fails, and names what failed", async () => {
    const record = await play(provideJob(), risky);
    expect(roles(record)).toEqual(["powers", "depth", "depth", "holders", "reporter"]);
    expect(memoOf(record)).toMatchObject({ decision: "reject", findings: [{ code: "wipe_key" }, { code: "holder_concentration" }] });
    expect(record.verdict.scoreBp).toBe(10_000);
  });
});

describe("a liquidity job's score", () => {
  const memo = (decision: Memo["decision"]): Memo => ({ decision, findings: [], venue: null, tokens_out: null, answer_units: null, allocation: null, text: "t" });
  const size = BigInt(hbar(2));
  const receipt = (hbarIn: string): ProvisionReceipt => ({ op: "add", token: SAUCE, hbar_in_tinybars: hbarIn, tokens_in: "1", tokens_kept: "0", lp_units: null, transaction: null });
  const trade = { receipts: [], shown: [], hbarIn: size, tokensOut: 113_370_078n, bestOut: 113_370_078n };
  const base = { token: SAUCE, sizeTinybars: size, truth: { decision: "approve" as const, findings: [] }, trade, provision: receipt("199392004"), evidence: [], limits: TEST_LIMITS };

  it("gives full marks for the addition from 95% of the brief's HBAR, and a share below", () => {
    expect(additionBp(receipt("190000000"), size)).toBe(10_000);
    expect(additionBp(receipt("95000000"), size)).toBe(5_000);
    expect(additionBp(null, size)).toBe(0);
  });

  it("halves the follow-through when the desk bought but added nothing", () => {
    expect(scoreProvide({ ...base, memo: memo("approve") }).scoreBp).toBe(10_000);
    const bought = scoreProvide({ ...base, memo: memo("approve"), provision: null });
    expect(bought.scoreBp).toBe(9_000);
    expect(bought.notes).toContain("trade 10000/10000, liquidity 0/10000");
  });

  it("scores nothing for buying or adding a token that fails, or for the wrong decision", () => {
    const failing = { ...base, truth: { decision: "reject" as const, findings: ["wipe_key" as const] } };
    expect(scoreProvide({ ...failing, memo: memo("reject"), trade: null }).notes[0]).toBe("the desk bought or added liquidity for a token that fails the brief");
    expect(scoreProvide({ ...failing, memo: memo("reject"), provision: null }).scoreBp).toBe(0);
    expect(scoreProvide({ ...base, memo: memo("reject") }).notes[0]).toBe("wrong decision: the right one was approve");
    expect(scoreProvide({ ...base, memo: null }).scoreBp).toBe(0);
  });
});

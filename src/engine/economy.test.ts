import { describe, expect, it } from "vitest";
import { FakeChain } from "../chain/fake";
import { FakeRegistry } from "../registry/fake";
import { silentLogger } from "../run/log";
import { engineConfig } from "./config";
import { foundEconomy, testJob, trainJob, type EconomyState, type SeedMind } from "./economy";
import { balanceOf, totalMoney } from "./ledger";
import { hbar } from "./money";
import type { JobView, Ports } from "./ports";
import { seededRng } from "./rng";
import { HOUSE, type Mind } from "./types";

const FLOAT = hbar(100);

/** Ports with a scripted wake-up rule and a fixed score. */
function scripted(wake: (mind: Mind, view: JobView) => boolean, scoreBp: number) {
  const chain = new FakeChain(FLOAT);
  const registry = new FakeRegistry();
  const ports: Ports = {
    model: {
      wake: async (mind, view) => wake(mind, view),
      act: async (_mind, view) => ({ step: view.step }),
      mutate: async (parent) => `${parent.genome}+skill`,
      amend: async (source) => `${source.genome}+fix`,
    },
    tools: { run: async (mind, _input, view) => ({ output: `${mind.role} at ${view.step}`, ok: true, final: mind.terminal }) },
    checker: { score: async () => ({ scoreBp, notes: [] }) },
    chain,
    registry,
    log: silentLogger,
  };
  return { ports, chain, registry };
}

/** The chain must hold exactly what the ledger says, for every account. */
function expectChainMatchesLedger(chain: FakeChain, state: EconomyState): void {
  expect(Object.fromEntries(chain.balances)).toEqual({ ...state.ledger });
  expect(totalMoney(state.ledger)).toBe(FLOAT);
}

const seeds: SeedMind[] = [
  { role: "powers", genome: "p", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "d", terminal: false, bid: hbar(0.12) },
  { role: "reporter", genome: "r", terminal: true, bid: hbar(0.1) },
];
/** Step 1: only the first mind. Step 2: the first two. Step 3 is the closing step. */
const workedWake = (mind: Mind, view: JobView): boolean => mind.serial <= view.step;
const quiet = { maxSteps: 3, birthInterval: 0, minPopulation: 0, rentInterval: 0 } as const;

describe("the spec's worked job", () => {
  it("pays +0.33, +0.30, +0.70 and settles once", async () => {
    const config = engineConfig(quiet);
    const { ports, chain } = scripted(workedWake, 9_800);
    const founded = await foundEconomy(seeds, FLOAT, config, ports);
    const { state, record } = await trainJob(founded, { id: "job-1", brief: "b" }, ports, config, seededRng(1));

    expect(record.steps.map((s) => [s.winner, s.paidTo, s.amount])).toEqual([
      ["m01", HOUSE, hbar(0.11)],
      ["m02", "m01", hbar(0.12)],
      ["m03", "m02", hbar(0.1)],
    ]);
    expect(record.end).toBe("final_answer");
    expect(record.signal).toBe(hbar(0.96));
    expect(balanceOf(state.ledger, "m01")).toBe(hbar(0.83));
    expect(balanceOf(state.ledger, "m02")).toBe(hbar(0.8));
    expect(balanceOf(state.ledger, "m03")).toBe(hbar(1.2));
    expect(balanceOf(state.ledger, HOUSE)).toBe(FLOAT - hbar(1.5) - hbar(1.33));
    expect(chain.transfers).toHaveLength(1);
    expect(record.transactions).toEqual(["fake-tx-1"]);
    expect(chain.messages.steps).toHaveLength(3);
    expect(chain.messages.jobs.at(-1)).toMatchObject({ t: "result", j: "job-1", s: 9_800, void: false });
    expectChainMatchesLedger(chain, state);
  });
});

describe("a failed job with a bankruptcy", () => {
  it("is void: survivors are restored, the bankrupt account is deleted, the role is refilled", async () => {
    const config = engineConfig(quiet);
    const { ports, chain, registry } = scripted(workedWake, 0);
    const founded = await foundEconomy(seeds, FLOAT, config, ports);
    const { state, record } = await trainJob(founded, { id: "job-1", brief: "b" }, ports, config, seededRng(5));

    expect(record.void).toBe(true);
    expect(record.settlement).toEqual([]);
    expect(record.deaths).toEqual([{ mind: "m03", cause: "job" }]);
    expect(balanceOf(state.ledger, "m01")).toBe(hbar(0.5));
    expect(balanceOf(state.ledger, "m02")).toBe(hbar(0.5));
    expect(chain.closed).toEqual(["m03"]);
    expect(chain.transfers).toEqual([]);
    expect(registry.records.get("m03")?.status).toBe("bankrupt");

    const refill = record.births.find((birth) => birth.reason === "role_refill");
    expect(refill?.mind).toMatchObject({ role: "reporter", parent: "m03", method: "amend", genome: "r+fix", bid: null });
    expect(state.minds.some((mind) => mind.role === "reporter")).toBe(true);
    expect(state.dead.map((mind) => mind.id)).toEqual(["m03"]);
    expectChainMatchesLedger(chain, state);
  });

  it("keeps the losses when rollback is switched off", async () => {
    const config = engineConfig({ ...quiet, rollback: false });
    const { ports, chain } = scripted(workedWake, 0);
    const founded = await foundEconomy(seeds, FLOAT, config, ports);
    const { state, record } = await trainJob(founded, { id: "job-1", brief: "b" }, ports, config, seededRng(5));

    expect(record.void).toBe(false);
    expect(balanceOf(state.ledger, "m01")).toBe(hbar(0.5) - hbar(0.11) + hbar(0.12) - 33_333_333);
    expect(record.deaths).toEqual([{ mind: "m03", cause: "job" }]);
    expectChainMatchesLedger(chain, state);
  });
});

describe("the job loop", () => {
  it("ends the job when nobody wakes up, and moves no money", async () => {
    const config = engineConfig(quiet);
    const { ports, chain } = scripted(() => false, 9_800);
    const founded = await foundEconomy(seeds, FLOAT, config, ports);
    const { state, record } = await trainJob(founded, { id: "job-1", brief: "b" }, ports, config, seededRng(1));
    expect(record.end).toBe("nobody_awake");
    expect(record.steps).toEqual([]);
    expect(state.ledger).toEqual(founded.ledger);
    expect(chain.transfers).toEqual([]);
  });

  it("lets only a closing mind act on the last step", async () => {
    const config = engineConfig({ ...quiet, maxSteps: 2 });
    const { ports } = scripted(() => true, 9_800);
    const founded = await foundEconomy(seeds, FLOAT, config, ports);
    const { record } = await trainJob(founded, { id: "job-1", brief: "b" }, ports, config, seededRng(1));
    expect(record.steps.map((s) => s.winner)).toEqual(["m02", "m03"]);
    expect(record.steps[1]?.awake).toEqual(["m03"]);
  });

  it("wastes the step when the action fails, and carries on", async () => {
    const config = engineConfig(quiet);
    const { ports } = scripted(workedWake, 9_800);
    const failing: Ports = {
      ...ports,
      tools: {
        run: async (mind, input, view) => {
          if (view.step === 1) throw new Error("tool down");
          return ports.tools.run(mind, input, view);
        },
      },
    };
    const founded = await foundEconomy(seeds, FLOAT, config, failing);
    const { record } = await trainJob(founded, { id: "job-1", brief: "b" }, failing, config, seededRng(1));
    expect(record.evidence[0]).toMatchObject({ ok: false, output: "error: the action failed" });
    expect(record.end).toBe("final_answer");
  });
});

describe("a test job", () => {
  it("moves no money and stores no bid", async () => {
    const config = engineConfig(quiet);
    const { ports, chain } = scripted(workedWake, 9_800);
    const novices = seeds.map((seed) => ({ ...seed, bid: null }));
    const founded = await foundEconomy(novices, FLOAT, config, ports);
    const record = await testJob(founded, { id: "held-out-1", brief: "b" }, ports, config);
    expect(record.mode).toBe("test");
    expect(record.steps).toHaveLength(3);
    expect(record.wealth).toEqual(founded.ledger);
    expect(founded.minds.every((mind) => mind.bid === null)).toBe(true);
    expect(chain.transfers).toEqual([]);
    expect(chain.messages.steps.every((message) => message.m === "test")).toBe(true);
  });
});

describe("rent", () => {
  it("bankrupts an idle mind and sweeps what it has left", async () => {
    const config = engineConfig({
      ...quiet,
      rentInterval: 1,
      rentFreeJobs: 0,
      protectedRoles: [],
      pMutateOnBankruptcy: 0,
      pAmendOnBankruptcy: 0,
    });
    const { ports, chain } = scripted(() => false, 9_800);
    let state = await foundEconomy(seeds, FLOAT, config, ports);
    const deaths: number[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const played = await trainJob(state, { id: `job-${i}`, brief: "b" }, ports, config, seededRng(1));
      state = played.state;
      deaths.push(played.record.deaths.length);
      expectChainMatchesLedger(chain, state);
    }
    expect(deaths).toEqual([0, 0, 3]);
    expect(state.minds).toEqual([]);
    expect(balanceOf(state.ledger, HOUSE)).toBe(FLOAT);
  });
});

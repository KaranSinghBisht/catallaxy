import { describe, expect, it } from "vitest";
import type { DeskJob } from "../desk/types";
import { PAPER_RESEARCH_CONFIG } from "../engine/config";
import type { EconomyState } from "../engine/economy";
import { newLedger } from "../engine/ledger";
import { hbar } from "../engine/money";
import type { Mind } from "../engine/types";
import { carryPopulation, checkFinal, finalBudget } from "./final-plan";

const mind = (serial: number, role: string, bid: number | null, terminal = false): Mind => ({
  id: `m${String(serial).padStart(2, "0")}`,
  serial,
  role,
  genome: `strategy of m${serial}`,
  bid,
  generation: 2,
  parent: "m01",
  method: "mutate",
  terminal,
});

const trained: EconomyState = {
  minds: [mind(64, "powers", hbar(0.21)), mind(3, "reporter", hbar(0.12), true), mind(40, "swap", null)],
  dead: [],
  ledger: newLedger(0),
  jobsRun: 60,
  nextSerial: 70,
  initialRoles: ["powers", "swap", "reporter"],
};

const job = (id: string, family: DeskJob["family"], live: boolean, network: "testnet" | "mainnet" = "mainnet"): DeskJob =>
  ({ id, family, network, snapshot: live ? null : { block: 1, timestamp: "1.0" }, tradeHbar: 1, token: "0.0.1", brief: "", rule: {} }) as unknown as DeskJob;

describe("the final run's founders", () => {
  it("carries every living mind in serial order, with its strategy and bid, then adds the roles it lacks", () => {
    const { seeds, sources } = carryPopulation(trained, ["powers", "swap", "liquidity", "reporter"], "generation 0", 24);
    expect(sources).toEqual(["m03", "m40", "m64", null]);
    expect(seeds.map((seed) => seed.role)).toEqual(["reporter", "swap", "powers", "liquidity"]);
    expect(seeds[2]).toEqual({ role: "powers", genome: "strategy of m64", terminal: false, bid: hbar(0.21) });
    expect(seeds[3]).toEqual({ role: "liquidity", genome: "generation 0", terminal: false, bid: null });
  });

  it("refuses a population without a reporter, or one above the limit", () => {
    const noReporter = { ...trained, minds: trained.minds.filter((one) => !one.terminal) };
    expect(() => carryPopulation(noReporter, ["powers"], "g0", 24)).toThrow("closes a job");
    expect(() => carryPopulation(trained, ["powers", "liquidity"], "g0", 3)).toThrow("above the limit of 3");
  });
});

describe("the final run's budget and checks", () => {
  const jobs = [job("f01", "A", true), job("f02", "G", true), job("f03", "E", false)];
  const budget = finalBudget(20, jobs, PAPER_RESEARCH_CONFIG);

  it("adds founding, births and fees for the house to the desk's live trades", () => {
    expect(budget.house).toBe(20 * hbar(1.5) + 3 * hbar(2) + hbar(5));
    expect(budget.desk).toBe(hbar(1 + 2) + hbar(2 * 1 + 2 + 3));
    expect(budget.total).toBe(budget.house + budget.desk);
  });

  it("needs --real-money and --max-hbar on mainnet, and refuses the flag on testnet", () => {
    expect(() => checkFinal("mainnet", false, jobs, budget, hbar(500))).toThrow("--real-money");
    expect(() => checkFinal("mainnet", true, jobs, budget, null)).toThrow("--max-hbar");
    expect(() => checkFinal("testnet", true, jobs, budget, null)).toThrow("for mainnet");
    expect(() => checkFinal("mainnet", true, jobs, budget, hbar(500))).not.toThrow();
  });

  it("refuses a budget above --max-hbar and a job on the other network", () => {
    expect(() => checkFinal("mainnet", true, jobs, budget, hbar(10))).toThrow("above --max-hbar 10");
    expect(() => checkFinal("testnet", false, jobs, budget, null)).toThrow("job f01 is on mainnet");
    expect(() => checkFinal("testnet", false, [job("f01", "A", true, "testnet")], budget, null)).not.toThrow();
  });
});

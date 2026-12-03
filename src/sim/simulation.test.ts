import { describe, expect, it } from "vitest";
import { totalMoney } from "../engine/ledger";
import { hbar } from "../engine/money";
import { simulate, type SimSetup } from "./simulation";

const setup: SimSetup = {
  seed: 7,
  jobs: 30,
  houseFloat: hbar(200),
  analystRoles: ["powers", "depth", "holders"],
  analystSkills: [0.85, 0.3],
  reporterSkills: [0.85, 0.3],
  config: { protectedRoles: ["reporter"] },
};

describe("a 30-job simulation on stand-in minds", () => {
  it("never creates or destroys money, and the chain always matches the ledger", async () => {
    const { state, chain, records } = await simulate(setup);
    expect(records).toHaveLength(30);
    expect(totalMoney(state.ledger)).toBe(setup.houseFloat);
    expect(Object.fromEntries(chain.balances)).toEqual({ ...state.ledger });
    for (const record of records) expect(totalMoney(record.wealth)).toBe(setup.houseFloat);
  });

  it("gives the same records for the same seed", async () => {
    const first = await simulate(setup);
    const second = await simulate(setup);
    expect(second.records).toEqual(first.records);
    expect(second.state).toEqual(first.state);
  });

  it("gives a different run for a different seed", async () => {
    const first = await simulate(setup);
    const other = await simulate({ ...setup, seed: 8 });
    expect(other.records).not.toEqual(first.records);
  });

  it("keeps the population within its limits and a reporter alive", async () => {
    const { state, records, config } = await simulate(setup);
    expect(state.minds.length).toBeLessThanOrEqual(config.maxPopulation);
    expect(state.minds.some((mind) => mind.role === "reporter")).toBe(true);
    expect(records.some((record) => record.births.length > 0)).toBe(true);
  });

  it("keeps every step message within a topic message's size", async () => {
    const { chain } = await simulate({ ...setup, jobs: 60 });
    const largest = Math.max(...chain.messages.steps.map((m) => Buffer.byteLength(JSON.stringify(m))));
    expect(largest).toBeLessThanOrEqual(1_024);
  });
});

import { describe, expect, it } from "vitest";
import type { EconomyState } from "../engine/economy";
import { totalMoney } from "../engine/ledger";
import { mean, withNetworkBalances } from "./report";

describe("taking the network's balances", () => {
  const state: EconomyState = { minds: [], dead: [], ledger: { house: 1_000, m01: 50, m02: 70 }, jobsRun: 3, nextSerial: 3, initialRoles: [] };

  it("changes only the minds that differ and keeps the total", () => {
    const rows = [
      { mind: "m01", account: "0.0.1", ledger: 50, network: 44 },
      { mind: "m02", account: "0.0.2", ledger: 70, network: 70 },
    ];
    const adjusted = withNetworkBalances(state, rows);
    expect(adjusted.ledger).toEqual({ house: 1_006, m01: 44, m02: 70 });
    expect(totalMoney(adjusted.ledger)).toBe(totalMoney(state.ledger));
  });

  it("leaves a mind alone when the network could not be read", () => {
    expect(withNetworkBalances(state, [{ mind: "m01", account: "0.0.1", ledger: 50, network: null }]).ledger).toEqual(state.ledger);
  });

  it("averages, and gives 0 for nothing", () => {
    expect(mean([1, 2, 6])).toBe(3);
    expect(mean([])).toBe(0);
  });
});

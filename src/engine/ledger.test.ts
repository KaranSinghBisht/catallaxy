import { describe, expect, it } from "vitest";
import {
  LedgerError,
  applyDeltas,
  balanceOf,
  closeAccount,
  credit,
  newLedger,
  openAccount,
  totalMoney,
  transfer,
} from "./ledger";
import { hbar } from "./money";
import { HOUSE } from "./types";

const start = openAccount(openAccount(newLedger(hbar(10)), "m01", hbar(0.5)), "m02", hbar(0.5));

describe("ledger", () => {
  it("funds a new account from the house", () => {
    expect(balanceOf(start, "m01")).toBe(hbar(0.5));
    expect(balanceOf(start, HOUSE)).toBe(hbar(9));
    expect(totalMoney(start)).toBe(hbar(10));
  });

  it("moves money and keeps the total", () => {
    const next = transfer(start, "m01", "m02", hbar(0.12));
    expect(balanceOf(next, "m01")).toBe(hbar(0.38));
    expect(balanceOf(next, "m02")).toBe(hbar(0.62));
    expect(totalMoney(next)).toBe(hbar(10));
  });

  it("lets wealth go below zero inside a job", () => {
    expect(balanceOf(credit(start, "m01", -hbar(0.9)), "m01")).toBe(-hbar(0.4));
  });

  it("treats a payment to oneself as no change", () => {
    expect(transfer(start, "m01", "m01", hbar(0.1))).toBe(start);
  });

  it("keeps the old ledger untouched, so a snapshot restores every wealth", () => {
    const snapshot = start;
    const after = transfer(credit(start, "m02", -hbar(2)), "m01", HOUSE, hbar(0.3));
    expect(after).not.toEqual(snapshot);
    expect(balanceOf(snapshot, "m01")).toBe(hbar(0.5));
    expect(balanceOf(snapshot, "m02")).toBe(hbar(0.5));
  });

  it("sweeps a closed account to the house", () => {
    const next = closeAccount(start, "m01");
    expect(balanceOf(next, HOUSE)).toBe(hbar(9.5));
    expect(() => balanceOf(next, "m01")).toThrow(LedgerError);
    expect(totalMoney(next)).toBe(hbar(10));
  });

  it("makes the house absorb a closed account's shortfall", () => {
    const next = closeAccount(credit(start, "m01", -hbar(0.7)), "m01");
    expect(balanceOf(next, HOUSE)).toBe(hbar(8.8));
  });

  it("rejects unknown accounts, duplicate accounts and unbalanced changes", () => {
    expect(() => balanceOf(start, "m99")).toThrow(LedgerError);
    expect(() => openAccount(start, "m01", 1)).toThrow(LedgerError);
    expect(() => applyDeltas(start, { m01: 5, m02: -4 })).toThrow(LedgerError);
    expect(() => transfer(start, "m01", "m02", -1)).toThrow(LedgerError);
    expect(() => closeAccount(start, HOUSE)).toThrow(LedgerError);
  });

  it("applies balanced changes", () => {
    const next = applyDeltas(start, { m01: hbar(0.33), m02: hbar(0.3), [HOUSE]: -hbar(0.63) });
    expect(balanceOf(next, "m01")).toBe(hbar(0.83));
    expect(totalMoney(next)).toBe(hbar(10));
  });
});

import { describe, expect, it } from "vitest";
import { engineConfig } from "./config";
import { bankruptMinds, isBankrupt } from "./credit";
import { balanceOf, credit, newLedger, openAccount, totalMoney } from "./ledger";
import { hbar } from "./money";
import { chargeRent, rentDue } from "./rent";
import { testMind } from "./testing";
import { HOUSE } from "./types";

const config = engineConfig();
const minds = [testMind(1, "depth"), testMind(2, "powers")];
const start = minds.reduce((ledger, mind) => openAccount(ledger, mind.id, hbar(0.5)), newLedger(hbar(10)));

describe("credit check", () => {
  it("uses wealth below zero by default (the released code)", () => {
    expect(isBankrupt(-1, config)).toBe(true);
    expect(isBankrupt(0, config)).toBe(false);
  });

  it("can use zero or below (Algorithm 1 as printed)", () => {
    const strict = engineConfig({ bankruptAt: "zero_or_below" });
    expect(isBankrupt(0, strict)).toBe(true);
    expect(isBankrupt(1, strict)).toBe(false);
  });

  it("lists the bankrupt minds", () => {
    const ledger = credit(start, "m02", -hbar(0.6));
    expect(bankruptMinds(ledger, minds, config).map((m) => m.id)).toEqual(["m02"]);
    expect(bankruptMinds(start, minds, config)).toEqual([]);
  });
});

describe("rent", () => {
  it("is due on every third job after the rent-free warm-up", () => {
    const due = Array.from({ length: 12 }, (_, i) => i + 1).filter((job) => rentDue(job, config));
    expect(due).toEqual([9, 12]);
  });

  it("is due from job 3 without a warm-up, and never when switched off", () => {
    expect(rentDue(3, engineConfig({ rentFreeJobs: 0 }))).toBe(true);
    expect(rentDue(3, engineConfig({ rentFreeJobs: 0, rent: 0 }))).toBe(false);
    expect(rentDue(3, engineConfig({ rentFreeJobs: 0, rentInterval: 0 }))).toBe(false);
  });

  it("moves the rent from every mind to the house", () => {
    const after = chargeRent(start, minds, config);
    expect(balanceOf(after, "m01")).toBe(hbar(0.3));
    expect(balanceOf(after, HOUSE)).toBe(hbar(9.4));
    expect(totalMoney(after)).toBe(hbar(10));
  });

  it("bankrupts an idle mind that started with 0.5 at the third rent", () => {
    const idle = [testMind(1, "depth")];
    let ledger = openAccount(newLedger(hbar(10)), "m01", hbar(0.5));
    const bankruptAfter: boolean[] = [];
    for (let i = 0; i < 3; i += 1) {
      ledger = chargeRent(ledger, idle, config);
      bankruptAfter.push(bankruptMinds(ledger, idle, config).length === 1);
    }
    expect(bankruptAfter).toEqual([false, false, true]);
  });
});

import { describe, expect, it } from "vitest";
import { balanceOf, newLedger, openAccount, totalMoney } from "./ledger";
import { hbar } from "./money";
import { payBid } from "./payments";
import { HOUSE } from "./types";

const start = openAccount(openAccount(newLedger(hbar(10)), "m01", hbar(0.5)), "m02", hbar(0.5));

describe("bucket-brigade payments", () => {
  it("pays the house on the first step", () => {
    const { ledger, paidTo } = payBid(start, "m01", null, hbar(0.11));
    expect(paidTo).toBe(HOUSE);
    expect(balanceOf(ledger, "m01")).toBe(hbar(0.39));
    expect(balanceOf(ledger, HOUSE)).toBe(hbar(9.11));
  });

  it("pays the previous step's winner afterwards", () => {
    const { ledger, paidTo } = payBid(start, "m02", "m01", hbar(0.12));
    expect(paidTo).toBe("m01");
    expect(balanceOf(ledger, "m02")).toBe(hbar(0.38));
    expect(balanceOf(ledger, "m01")).toBe(hbar(0.62));
    expect(totalMoney(ledger)).toBe(hbar(10));
  });

  it("changes nothing when the same mind wins twice in a row", () => {
    const { ledger, paidTo } = payBid(start, "m01", "m01", hbar(0.11));
    expect(paidTo).toBe("m01");
    expect(ledger).toBe(start);
  });
});

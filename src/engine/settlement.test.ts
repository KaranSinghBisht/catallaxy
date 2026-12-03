import { describe, expect, it } from "vitest";
import { engineConfig } from "./config";
import { applyDeltas, newLedger, openAccount } from "./ledger";
import { hbar } from "./money";
import { payBid } from "./payments";
import { chargeRent } from "./rent";
import { pathRewards } from "./rewards";
import { MAX_LEGS, netLegs, toTransfers, transferTotal } from "./settlement";
import { mindId, testMind } from "./testing";
import { HOUSE } from "./types";

const config = engineConfig();
const ids = ["m01", "m02", "m03"];
const before = ids.reduce((ledger, id) => openAccount(ledger, id, hbar(0.5)), newLedger(hbar(10)));

/** The spec's worked job: bids 0.11, 0.12, 0.10 and a score of 0.98. */
function workedJob(scoreBp: number) {
  let ledger = payBid(before, "m01", null, hbar(0.11)).ledger;
  ledger = payBid(ledger, "m02", "m01", hbar(0.12)).ledger;
  ledger = payBid(ledger, "m03", "m02", hbar(0.1)).ledger;
  const rewards = pathRewards({ path: ids, finalAuthor: "m03", scoreBp, config });
  return applyDeltas(ledger, rewards.deltas);
}

describe("settlement", () => {
  it("nets the worked job to +0.33, +0.30, +0.70 and −1.33 for the house", () => {
    const transfers = toTransfers(netLegs(before, workedJob(9_800), ids));
    expect(transfers).toEqual([
      [
        { account: "m01", amount: hbar(0.33) },
        { account: "m02", amount: hbar(0.3) },
        { account: "m03", amount: hbar(0.7) },
        { account: HOUSE, amount: -hbar(1.33) },
      ],
    ]);
    expect(transferTotal(transfers[0] ?? [])).toBe(0);
  });

  it("settles a failed job as payments to the house, summing to zero", () => {
    const [transfer] = toTransfers(netLegs(before, workedJob(0), ids));
    expect(transfer?.find((leg) => leg.account === "m03")?.amount).toBe(-93_333_333);
    expect(transferTotal(transfer ?? [])).toBe(0);
  });

  it("settles nothing for a void job (the ledger was restored)", () => {
    expect(toTransfers(netLegs(before, before, ids))).toEqual([]);
  });

  it("leaves out minds that no longer have an account", () => {
    const { m02: _closed, ...after } = workedJob(9_800);
    expect(netLegs(before, after, ids).map((leg) => leg.account)).toEqual(["m01", "m03"]);
  });

  it("splits rent for 24 minds into balanced transfers of at most 10 legs", () => {
    const minds = Array.from({ length: 24 }, (_, i) => testMind(i + 1, "depth"));
    const funded = minds.reduce((ledger, mind) => openAccount(ledger, mind.id, hbar(0.5)), newLedger(hbar(20)));
    const charged = chargeRent(funded, minds, config);
    const transfers = toTransfers(netLegs(funded, charged, minds.map((mind) => mind.id)));
    expect(transfers.map((t) => t.length)).toEqual([10, 10, 7]);
    expect(transfers.every((t) => t.length <= MAX_LEGS && transferTotal(t) === 0)).toBe(true);
    expect(transfers[2]?.at(-1)).toEqual({ account: HOUSE, amount: hbar(1.2) });
    expect(mindId(24)).toBe("m24");
  });

  it("omits the house when a group already balances", () => {
    const legs = [
      { account: "m01", amount: 5 },
      { account: "m02", amount: -5 },
    ];
    expect(toTransfers(legs)).toEqual([legs]);
  });
});

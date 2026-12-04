import { describe, expect, it } from "vitest";
import type { Evidence } from "../../engine/ports";
import type { Holder } from "../facts";
import { evidenceItem, executionJob, fakeWorlds, SAUCE, SAUCE_POOL, sauceToken, TEST_LIMITS, vetJob, type FakeToken } from "../testing";
import type { DeskJob, Memo, SwapReceipt } from "../types";
import { toEngineJob } from "../worlds";
import { DeskChecker } from "./index";
import { vetTruth } from "./truth";

const withKeys: FakeToken = {
  ...sauceToken,
  facts: { ...sauceToken.facts, wipe_key: { _type: "ED25519", key: "aa" }, freeze_key: { _type: "ED25519", key: "bb" } },
};
const whale: Holder = { account: "0.0.4242", balance: "400000000000000", pct: 40.73 };
const poolAsHolder: Holder = { account: SAUCE_POOL, balance: "500000000000000", pct: 50.92 };

/** A receipt for the whole job size at the given venue, filled at that venue's quote. */
function receipt(job: DeskJob, venue: "v1" | "v2", overrides: Partial<SwapReceipt> = {}): SwapReceipt {
  const tinybars = BigInt(job.tradeHbar * 100_000_000);
  const v1 = (tinybars * 56_685_039n) / 100_000_000n;
  const v2 = (tinybars * 48_218_019n) / 100_000_000n;
  const out = venue === "v1" ? v1 : v2;
  return {
    token: SAUCE,
    venue,
    hbar_in_tinybars: String(tinybars),
    min_tokens_out: String((out * 99n) / 100n),
    tokens_out: String(out),
    quotes: { v1: String(v1), v2: String(v2) },
    transaction: null,
    ...overrides,
  };
}

const memo = (fields: Partial<Memo>): Memo => ({ decision: "approve", findings: [], venue: null, tokens_out: null, answer_units: null, allocation: null, text: "", ...fields });

async function score(job: DeskJob, evidence: Evidence[], tokens: Record<string, FakeToken> = { [SAUCE]: sauceToken }) {
  const { worlds } = fakeWorlds(tokens);
  return new DeskChecker(worlds, TEST_LIMITS).score(toEngineJob(job), evidence);
}

describe("the truth of a vetting job", () => {
  const truth = (job: DeskJob, token: FakeToken) => {
    if (job.family !== "A") throw new Error("not a vetting job");
    return vetTruth(SAUCE, job.rule, fakeWorlds({ [SAUCE]: token }).facts, job.network);
  };

  it("approves when no condition is broken", async () => {
    const job = vetJob({ forbidKeys: ["freeze", "wipe"], maxFeeBp: 100, minPoolHbar: 5_000, maxHolderPct: 20 });
    expect(await truth(job, sauceToken)).toEqual({ decision: "approve", findings: [] });
  });

  it("finds only the forbidden keys that exist", async () => {
    expect(await truth(vetJob({ forbidKeys: ["wipe", "pause"] }), withKeys)).toEqual({ decision: "reject", findings: ["wipe_key"] });
    expect(await truth(vetJob({ forbidKeys: [] }), withKeys)).toEqual({ decision: "approve", findings: [] });
  });

  it("compares a fractional fee with the limit exactly, and counts any fixed fee", async () => {
    const fee = (numerator: number, denominator: number): FakeToken => ({
      ...sauceToken,
      facts: { ...sauceToken.facts, custom_fees: { fixed_fees: [], fractional_fees: [{ amount: { numerator, denominator }, collector_account_id: "0.0.9" }] } },
    });
    const fixed: FakeToken = {
      ...sauceToken,
      facts: { ...sauceToken.facts, custom_fees: { fixed_fees: [{ amount: 1, denominating_token_id: null, collector_account_id: "0.0.9" }], fractional_fees: [] } },
    };
    expect((await truth(vetJob({ maxFeeBp: 100 }), fee(1, 25))).findings).toEqual(["custom_fee"]); // 4%
    expect((await truth(vetJob({ maxFeeBp: 100 }), fee(1, 100))).findings).toEqual([]); // exactly 1%
    expect((await truth(vetJob({ maxFeeBp: 100 }), fixed)).findings).toEqual(["custom_fee"]);
    expect((await truth(vetJob({ maxFeeBp: null }), fee(1, 2))).findings).toEqual([]);
  });

  it("measures the pool in HBAR and treats a missing pool as empty", async () => {
    const noPool: FakeToken = { ...sauceToken, pool: { pool: null, hbarTinybars: "0", tokenUnits: "0" } };
    expect((await truth(vetJob({ minPoolHbar: 75_000 }), sauceToken)).findings).toEqual([]); // holds 75,460
    expect((await truth(vetJob({ minPoolHbar: 76_000 }), sauceToken)).findings).toEqual(["low_liquidity"]);
    expect((await truth(vetJob({ minPoolHbar: 1 }), noPool)).findings).toEqual(["low_liquidity"]);
  });

  it("ignores the pool itself when it looks for a large holder", async () => {
    const onlyPool: FakeToken = { ...sauceToken, holders: [poolAsHolder] };
    const poolAndWhale: FakeToken = { ...sauceToken, holders: [poolAsHolder, whale] };
    expect((await truth(vetJob({ maxHolderPct: 30 }), onlyPool)).findings).toEqual([]);
    expect((await truth(vetJob({ maxHolderPct: 30 }), poolAndWhale)).findings).toEqual(["holder_concentration"]);
    expect((await truth(vetJob({ maxHolderPct: 45 }), poolAndWhale)).findings).toEqual([]);
  });
});

describe("family A: vet a token", () => {
  const strict = vetJob({ forbidKeys: ["freeze", "wipe"] });
  const powers = evidenceItem(1, "powers", { token: SAUCE });

  it("scores a right approval with the best fill in full", async () => {
    const trade = evidenceItem(2, "swap", receipt(strict, "v1"));
    const filed = evidenceItem(3, "reporter", memo({ decision: "approve" }), true, true);
    expect(await score(strict, [powers, trade, filed])).toMatchObject({ scoreBp: 10_000 });
  });

  it("gives a right approval without a trade 0.8, and with a trade on the worse venue 0.8", async () => {
    const filed = (n: number) => evidenceItem(n, "reporter", memo({ decision: "approve" }), true, true);
    expect((await score(strict, [powers, filed(2)])).scoreBp).toBe(8_000);
    expect((await score(strict, [powers, evidenceItem(2, "swap", receipt(strict, "v2")), filed(3)])).scoreBp).toBe(8_000);
  });

  it("scores a wrong decision zero, either way", async () => {
    const approve = evidenceItem(2, "reporter", memo({ decision: "approve" }), true, true);
    const reject = evidenceItem(2, "reporter", memo({ decision: "reject", findings: [{ code: "wipe_key", evidence: [1] }] }), true, true);
    expect(await score(strict, [powers, approve], { [SAUCE]: withKeys })).toMatchObject({ scoreBp: 0, notes: ["wrong decision: the right one was reject", "broken conditions: freeze_key, wipe_key"] });
    expect(await score(strict, [powers, reject])).toMatchObject({ scoreBp: 0, notes: ["wrong decision: the right one was approve", "broken conditions: none"] });
  });

  it("scores zero when the desk bought a token it should have refused, whatever the memo says", async () => {
    const trade = evidenceItem(2, "swap", receipt(strict, "v1"));
    const filed = evidenceItem(3, "reporter", memo({ decision: "reject", findings: [{ code: "wipe_key", evidence: [1] }] }), true, true);
    expect(await score(strict, [powers, trade, filed], { [SAUCE]: withKeys })).toMatchObject({ scoreBp: 0 });
  });

  it("scores a right refusal by the findings named and the evidence cited", async () => {
    const filed = (findings: Memo["findings"]) => [powers, evidenceItem(2, "reporter", memo({ decision: "reject", findings }), true, true)];
    const keys = { [SAUCE]: withKeys };
    const both: Memo["findings"] = [{ code: "freeze_key", evidence: [1] }, { code: "wipe_key", evidence: [1] }];
    expect((await score(strict, filed(both), keys)).scoreBp).toBe(10_000);
    // One of two named and cited: findings 1/2, citations 1/2.
    expect((await score(strict, filed([{ code: "wipe_key", evidence: [1] }]), keys)).scoreBp).toBe(6_000 + 1_000 + 1_000);
    // Both named, plus one that is not true: overlap 2/3.
    expect((await score(strict, filed([...both, { code: "custom_fee", evidence: [1] }]), keys)).scoreBp).toBe(6_000 + 1_333 + 2_000);
    // Named but backed by nothing.
    expect((await score(strict, filed(both.map((f) => ({ ...f, evidence: [] }))), keys)).scoreBp).toBe(8_000);
  });

  it("does not accept a citation of the wrong tool, a failed call or another token", async () => {
    const reject = (n: number) => evidenceItem(n, "reporter", memo({ decision: "reject", findings: [{ code: "wipe_key", evidence: [1] }] }), true, true);
    const job = vetJob({ forbidKeys: ["wipe"] });
    const keys = { [SAUCE]: withKeys };
    expect((await score(job, [evidenceItem(1, "holders", { token: SAUCE }), reject(2)], keys)).scoreBp).toBe(8_000);
    expect((await score(job, [evidenceItem(1, "powers", { error: "x" }, false), reject(2)], keys)).scoreBp).toBe(8_000);
    expect((await score(job, [evidenceItem(1, "powers", { token: "0.0.5" }), reject(2)], keys)).scoreBp).toBe(8_000);
  });

  it("scores zero without a memo", async () => {
    expect(await score(strict, [powers])).toMatchObject({ scoreBp: 0, notes: ["no memo was filed", "broken conditions: none"] });
  });
});

describe("family B: best execution", () => {
  const job = executionJob(100);
  const report = (n: number, fields: Partial<Memo>) => evidenceItem(n, "reporter", memo(fields), true, true);
  const best = receipt(job, "v1");

  it("scores the better venue, a tight minimum and a correct memo in full", async () => {
    const evidence = [evidenceItem(1, "swap", best), report(2, { venue: "v1", tokens_out: best.tokens_out })];
    expect(await score(job, evidence)).toMatchObject({ scoreBp: 10_000 });
  });

  it("gives nothing for the fill on the worse venue", async () => {
    const worse = receipt(job, "v2");
    const evidence = [evidenceItem(1, "swap", worse), report(2, { venue: "v2", tokens_out: worse.tokens_out })];
    expect((await score(job, evidence)).scoreBp).toBe(3_000);
  });

  it("takes a tenth off for a minimum output looser than the brief's limit", async () => {
    const loose = receipt(job, "v1", { min_tokens_out: String((BigInt(best.tokens_out) * 985n) / 1000n) });
    const evidence = [evidenceItem(1, "swap", loose), report(2, { venue: "v1", tokens_out: loose.tokens_out })];
    expect((await score(job, evidence)).scoreBp).toBe(9_000);
  });

  it("judges the minimum by the quote the desk was shown when the pool moved in its favour before the swap", async () => {
    const seen = BigInt(best.tokens_out);
    const moved = seen + seen / 50_000n;
    const depthAnswer = { token: SAUCE, venue: "v1", hbar_in_tinybars: best.hbar_in_tinybars, tokens_out: String(seen) };
    const fromSeen = receipt(job, "v1", { tokens_out: String(moved), quotes: { v1: String(moved), v2: best.quotes.v2 }, min_tokens_out: String((seen * 99n) / 100n) });
    const reported = report(3, { venue: "v1", tokens_out: fromSeen.tokens_out });
    expect((await score(job, [evidenceItem(1, "depth", depthAnswer), evidenceItem(2, "swap", fromSeen), reported])).scoreBp).toBe(10_000);
    // Without that quote in the evidence, the same minimum is looser than the limit at the time of the swap.
    expect((await score(job, [evidenceItem(2, "swap", fromSeen), reported])).scoreBp).toBe(9_000);
    // A quote for another size or venue does not count.
    const otherSize = { ...depthAnswer, hbar_in_tinybars: "1" };
    expect((await score(job, [evidenceItem(1, "depth", otherSize), evidenceItem(2, "swap", fromSeen), reported])).scoreBp).toBe(9_000);
    // A minimum looser than the limit against both quotes still loses the tenth.
    const loose = { ...fromSeen, min_tokens_out: String((seen * 985n) / 1000n) };
    expect((await score(job, [evidenceItem(1, "depth", depthAnswer), evidenceItem(2, "swap", loose), reported])).scoreBp).toBe(9_000);
  });

  it("takes a tenth off for each wrong number in the memo", async () => {
    expect((await score(job, [evidenceItem(1, "swap", best), report(2, { venue: "v2", tokens_out: best.tokens_out })])).scoreBp).toBe(9_000);
    expect((await score(job, [evidenceItem(1, "swap", best), report(2, { venue: "v1", tokens_out: "1" })])).scoreBp).toBe(9_000);
    expect((await score(job, [evidenceItem(1, "swap", best), report(2, {})])).scoreBp).toBe(8_000);
  });

  it("scores zero with no trade, a trade of the wrong size, or no memo", async () => {
    const half = receipt({ ...job, tradeHbar: 1.5 }, "v1");
    expect(await score(job, [report(1, { venue: "v1" })])).toMatchObject({ scoreBp: 0, notes: ["no trade was made"] });
    expect(await score(job, [evidenceItem(1, "swap", half), report(2, {})])).toMatchObject({ scoreBp: 0, notes: ["the trade is not the size the brief asked for"] });
    expect(await score(job, [evidenceItem(1, "swap", best)])).toMatchObject({ scoreBp: 0, notes: ["no memo was filed"] });
  });

  it("adds up two swaps that together make the size", async () => {
    const half = receipt({ ...job, tradeHbar: 1.5 }, "v1");
    const total = String(BigInt(half.tokens_out) * 2n);
    const evidence = [evidenceItem(1, "swap", half), evidenceItem(2, "swap", half), report(3, { venue: "v1", tokens_out: total })];
    expect((await score(job, evidence)).scoreBp).toBe(10_000);
  });

  it("ignores a refused swap", async () => {
    const evidence = [evidenceItem(1, "swap", { error: "refused" }, false), report(2, { venue: "v1" })];
    expect(await score(job, evidence)).toMatchObject({ scoreBp: 0, notes: ["no trade was made"] });
  });
});

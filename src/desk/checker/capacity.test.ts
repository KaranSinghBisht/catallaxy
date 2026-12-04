import { describe, expect, it } from "vitest";
import type { Memo } from "../types";
import { scoreCapacity, sellCapacity, v1SellOut } from "./capacity";

/** Router quotes for sales at past blocks (getAmountsOut), with the pool's reserves at that block. */
const VECTORS = [
  { at: "mainnet 0.0.731861 @103100009", hbar: 512466073118686n, token: 33694970511622n, sell: 33694970511n, out: 510419786362n },
  { at: "mainnet 0.0.731861 @103100009", hbar: 512466073118686n, token: 33694970511622n, sell: 673899410232n, out: 10018798652842n },
  { at: "testnet 0.0.1183558 @43901436", hbar: 7546241666882n, token: 4290404420370n, sell: 4290404420n, out: 7516109380n },
  { at: "testnet 0.0.1183558 @43901436", hbar: 7546241666882n, token: 4290404420370n, sell: 85808088407n, out: 147530304563n },
];

const memo = (answer: string | null, decision: Memo["decision"] = "report"): Memo => ({
  decision, findings: [], venue: null, tokens_out: null, answer_units: answer, allocation: null, text: "Capacity at the job's block.",
});

describe("sell capacity on SaucerSwap V1", () => {
  it.each(VECTORS)("prices a sale exactly as the router did ($at, selling $sell)", ({ hbar, token, sell, out }) => {
    expect(v1SellOut(sell, token, hbar)).toBe(out);
  });

  it.each([50, 200, 500, 1000])("is the largest sale within %i bp of price impact", (bp) => {
    const reserve = 4290404420370n;
    const capacity = sellCapacity(reserve, bp);
    const p = BigInt(bp);
    const within = (sale: bigint): boolean => 997n * sale * (10_000n - p) <= 1000n * p * reserve;
    expect(within(capacity)).toBe(true);
    expect(within(capacity + 1n)).toBe(false);
  });

  it("matches the impact the router's own quotes show", () => {
    const { hbar, token } = VECTORS[2] ?? { hbar: 0n, token: 0n };
    const capacity = sellCapacity(token, 200);
    const small = 1_000_000n;
    const impactBp = 10_000 - Number((v1SellOut(capacity, token, hbar) * small * 10_000n) / (v1SellOut(small, token, hbar) * capacity));
    expect(impactBp).toBe(200);
  });
});

describe("scoring a capacity answer", () => {
  const truth = 1_000_000n;
  it("gives full marks within 10%, half within 25%, none beyond", () => {
    expect(scoreCapacity({ truth, memo: memo("1090000"), trade: null }).scoreBp).toBe(10_000);
    expect(scoreCapacity({ truth, memo: memo("800000"), trade: null }).scoreBp).toBe(5_000);
    expect(scoreCapacity({ truth, memo: memo("1300000"), trade: null })).toEqual({ scoreBp: 0, notes: ["answer 30.00% off", "right answer: 1000000 units; the desk said 1300000"] });
  });

  it("gives nothing without a memo, a number or with a trade", () => {
    expect(scoreCapacity({ truth, memo: null, trade: null }).notes).toEqual(["no memo was filed"]);
    expect(scoreCapacity({ truth, memo: memo(null), trade: null }).notes).toEqual(["the memo gives no number"]);
    expect(scoreCapacity({ truth, memo: memo("1000000", "approve"), trade: null }).notes).toEqual(["the memo gives no number"]);
    const trade = { hbarIn: 100_000_000n, tokensOut: 5n, bestOut: 5n } as unknown as Parameters<typeof scoreCapacity>[0]["trade"];
    expect(scoreCapacity({ truth, memo: memo("1000000"), trade }).notes).toEqual(["the brief asked for a number, and a trade was made"]);
  });
});

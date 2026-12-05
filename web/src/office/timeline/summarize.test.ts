import { describe, expect, it } from "vitest";
import { summarize } from "./summarize";

// Outputs copied from run-2 and run-3's records.
const POWERS = JSON.stringify({ token: "0.0.7869664", symbol: "A50LP", admin_key: { key: "x" }, freeze_key: null, wipe_key: null, pause_key: { key: "x" }, kyc_key: null });
const SWAP = '{"token":"0.0.3772909","venue":"v2","hbar_in_tinybars":"200000000","min_tokens_out":"28347472","tokens_out":"28490123","quotes":{"v1":null,"v2":"28490123"},"transaction":"0.0.11719087@1796430746.326184616"}';

describe("summarize", () => {
  it("lists a token's risky keys, set and unset", () => {
    expect(summarize("powers", { token: "0.0.7869664" }, POWERS, true).text).toBe("A50LP: pause key · no freeze, wipe or KYC key");
    const clean = JSON.stringify({ symbol: "SAFE", freeze_key: null, wipe_key: null, pause_key: null, kyc_key: null });
    expect(summarize("powers", {}, clean, true).text).toBe("SAFE: no freeze, wipe, pause or KYC key");
  });

  it("never guesses a key the output does not mention", () => {
    expect(summarize("powers", {}, JSON.stringify({ symbol: "X" }), true).text).toBe("X: token read");
  });

  it("reports a swap with its HashScan transaction", () => {
    expect(summarize("swap", {}, SWAP, true)).toEqual({ text: "swapped 2 HBAR → 28,490,123 units on V2", transaction: "0.0.11719087@1796430746.326184616" });
  });

  it("summarizes each analyst in one line", () => {
    const cases: [string, string, string][] = [
      ["holders", '{"total_supply":"40000500","holders_with_1pct_or_more":1,"top":[{"account":"0.0.8498902","balance":"40000000","pct":99.99}]}', "top holder 99.99% · 1 holding 1% or more"],
      ["history", '{"price_drop_pct":12.5,"hbar_drain_pct":0}', "price −12.5% · HBAR drained 0%"],
      ["history", '{"price_drop_pct":0,"hbar_drain_pct":3}', "price unchanged · HBAR drained 3%"],
      ["feed", '{"symbol":"USDC","gap_pct":-2.83}', "USDC: oracle vs pool -2.83%"],
      ["depth", '{"venue":"v2","hbar_in_tinybars":"200000000","tokens_out":"28490123"}', "2 HBAR → 28,490,123 units on V2"],
      ["calc", '{"expression":"1+1","value":"2"}', "= 2"],
      ["liquidity", '{"op":"add","hbar_in_tinybars":"100000000","transaction":null}', "added 1 HBAR"],
      ["liquidity", '{"op":"show","pool_hbar_tinybars":"5473690522"}', "pool holds 54.74 HBAR"],
      ["schedule", '{"op":"propose","hbar":10,"runs_when":"the client signs"}', "scheduled 10 HBAR, runs when the client signs"],
      ["schedule", '{"op":"cancel","hbar":25,"cancelled":true}', "cancelled 25 HBAR"],
      ["schedule", '{"op":"show","moves":[]}', "no scheduled moves"],
      ["yields", '{"pools":[{"project":"isle-finance","symbol":"USDC","apy_pct":32.37}]}', "1 pools · best 32.37% (isle-finance USDC)"],
    ];
    for (const [role, output, text] of cases) expect(summarize(role, {}, output, true).text, role).toBe(text);
  });

  it("shows a memo's decision", () => {
    expect(summarize("reporter", { decision: "reject", text: "…" }, '{"ok":true}', true).text).toBe("memo: reject");
  });

  it("shows a failure's error and no transaction", () => {
    const failed = summarize("powers", { token: "0.0.1234" }, '{"error":"no such token: 0.0.1234"}', false);
    expect(failed).toEqual({ text: "failed: no such token: 0.0.1234", transaction: null });
  });

  it("shows output that is not JSON as it is, clipped", () => {
    const long = `plain ${"x".repeat(300)}`;
    const { text } = summarize("swap", {}, long, true);
    expect(text.startsWith("plain x")).toBe(true);
    expect(text.length).toBe(120);
    expect(text.endsWith("…")).toBe(true);
  });
});

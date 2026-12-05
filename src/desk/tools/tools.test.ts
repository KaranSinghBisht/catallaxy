import { describe, expect, it } from "vitest";
import type { Evidence, ToolResult } from "../../engine/ports";
import type { Holder } from "../facts";
import { capacityJob, evidenceItem, executionJob, fakeWorlds, reviewJob, roleMind, SAUCE, SAUCE_POOL, sauceToken, TEST_LIMITS, vetJob, viewOf, type FakeToken } from "../testing";
import { memoSchema, type DeskJob } from "../types";
import { strictSchema } from "../../model/schema";
import { DeskTools } from "./index";
import { SIMULATED } from "./tool";

const OTHER = "0.0.777";

function desk(tokens: Record<string, FakeToken> = { [SAUCE]: sauceToken }) {
  const { worlds, facts } = fakeWorlds(tokens);
  const tools = new DeskTools(worlds, TEST_LIMITS);
  const run = (role: string, input: unknown, job: DeskJob = vetJob(), evidence: readonly Evidence[] = []): Promise<ToolResult> =>
    tools.run(roleMind(role), input, viewOf(job, evidence));
  return { run, facts, tools };
}

const read = (result: ToolResult): Record<string, unknown> => JSON.parse(result.output) as Record<string, unknown>;

describe("powers", () => {
  it("returns the token's keys and fees in the mirror node's format", async () => {
    const result = await desk().run("powers", { token: SAUCE });
    expect(result).toMatchObject({ ok: true, final: false });
    expect(read(result)).toMatchObject({
      token: SAUCE,
      symbol: "SAUCE",
      decimals: 6,
      total_supply: "981891377031000",
      freeze_key: null,
      wipe_key: null,
      admin_key: { _type: "ED25519", key: "5214e9443d143d04…" },
      custom_fees: { fixed_fees: [], fractional_fees: [] },
    });
  });

  it("refuses an unknown token and a malformed one", async () => {
    const { run } = desk();
    expect(read(await run("powers", { token: OTHER }))).toEqual({ error: `no such token: ${OTHER}` });
    const malformed = await run("powers", { token: "SAUCE" });
    expect(malformed.ok).toBe(false);
    expect(malformed.output).toContain("bad input: token");
  });
});

describe("depth", () => {
  it("quotes v1 with the pool's reserves in native units", async () => {
    expect(read(await desk().run("depth", { token: SAUCE, hbar: 3, venue: "v1" }))).toEqual({
      token: SAUCE,
      venue: "v1",
      hbar_in_tinybars: "300000000",
      tokens_out: "170055117",
      pool: { account: SAUCE_POOL, hbar_tinybars: "7546041666882", token_units: "4290517791946" },
    });
  });

  it("quotes v2 without a pool, and says so when a venue has none", async () => {
    const noV2 = { [SAUCE]: { ...sauceToken, perHbar: { v1: 56_685_039, v2: null } } };
    expect(read(await desk().run("depth", { token: SAUCE, hbar: 3, venue: "v2" }))).toMatchObject({ tokens_out: "144654057" });
    const result = await desk(noV2).run("depth", { token: SAUCE, hbar: 3, venue: "v2" });
    expect(result.ok).toBe(true);
    expect(read(result)).toEqual({ token: SAUCE, venue: "v2", hbar_in_tinybars: "300000000", tokens_out: null });
  });
});

describe("holders", () => {
  it("returns at most ten and says how many there are", async () => {
    const many: Holder[] = Array.from({ length: 14 }, (_, i) => ({ account: `0.0.${900 + i}`, balance: String(1_000 - i), pct: 5 - i * 0.1 }));
    const result = read(await desk({ [SAUCE]: { ...sauceToken, holders: many } }).run("holders", { token: SAUCE }));
    expect(result.holders_with_1pct_or_more).toBe(14);
    expect(result.top).toHaveLength(10);
    expect((result.top as Holder[])[0]).toEqual(many[0]);
  });
});

describe("swap", () => {
  const order = { token: SAUCE, hbar: 2, venue: "v1", min_tokens_out: "112236377" } as const; // 1% under the quote

  it("buys within the limits and writes a receipt with both venues' quotes", async () => {
    const result = await desk().run("swap", order);
    expect(result.ok).toBe(true);
    expect(read(result)).toEqual({
      token: SAUCE,
      venue: "v1",
      hbar_in_tinybars: "200000000",
      min_tokens_out: "112236377",
      tokens_out: "113370078",
      quotes: { v1: "113370078", v2: "96436038" },
      transaction: null,
      // A simulated swap says that it counts, so the reporter does not read the missing transaction as a failure.
      note: SIMULATED,
    });
  });

  it.each([
    ["another token than the job's", { ...order, token: OTHER }, "the desk will not buy another token"],
    ["more than one action may spend", { ...order, hbar: 6 }, "one action may spend at most 5 HBAR"],
    ["more than the job's budget", { ...order, hbar: 2.5 }, "more than this job's budget"],
    ["a minimum output of zero", { ...order, min_tokens_out: "0" }, `min_tokens_out must be above zero: the depth tool gives the quote for ${order.hbar} HBAR on ${order.venue}`],
    ["a minimum output more than 2% under the quote", { ...order, min_tokens_out: "110000000" }, "allows more than 2% slippage: it must be at least 98% of the current quote; the depth tool gives"],
    ["a minimum output above the quote", { ...order, min_tokens_out: "120000000" }, "above the current quote"],
  ])("refuses %s", async (_what, input, reason) => {
    const result = await desk().run("swap", input, vetJob({}, { tradeHbar: order.hbar }));
    expect(result).toMatchObject({ ok: false, final: false });
    expect(result.output).toContain(reason);
  });

  // These jobs carry a trade budget in their files, so nothing but the family stops a purchase on them.
  it.each([
    ["a question about what could be sold", capacityJob(), "tells the desk not to trade"],
    ["a review of a holding", reviewJob(), "tells the desk not to trade"],
    ["a move that waits for the client's signature", { ...vetJob(), family: "F", kind: "propose", tradeHbar: 20 } as DeskJob, "propose it with the schedule tool"],
  ])("is closed for %s, whatever the order", async (_what, job, reason) => {
    const result = await desk().run("swap", order, job);
    expect(result).toMatchObject({ ok: false, final: false });
    expect(result.output).toContain(reason);
  });

  it("stays open for the jobs that are a purchase", async () => {
    for (const job of [vetJob({}, { tradeHbar: order.hbar }), executionJob()]) expect((await desk().run("swap", order, job)).ok).toBe(true);
  });

  it("refuses a token that is not on the allowlist, even when the job names it", async () => {
    const tokens = { [OTHER]: { ...sauceToken, facts: { ...sauceToken.facts, token_id: OTHER } } };
    const result = await desk(tokens).run("swap", { ...order, token: OTHER }, vetJob({}, { token: OTHER }));
    expect(result.output).toContain("not on the desk's allowlist");
  });

  it("refuses a venue with no pool", async () => {
    const noV2 = { [SAUCE]: { ...sauceToken, perHbar: { v1: 56_685_039, v2: null } } };
    const result = await desk(noV2).run("swap", { ...order, venue: "v2" });
    expect(result.output).toContain("no pool");
  });

  it("counts earlier swaps in the job against the budget", async () => {
    const { run } = desk();
    const first = await run("swap", order);
    const spent = [{ ...evidenceItem(1, "swap", JSON.parse(first.output)) }];
    const second = await run("swap", { ...order, hbar: 0.5, min_tokens_out: "28200000" }, vetJob(), spent);
    expect(second.output).toContain("more than this job's budget");
  });

  it("requires a minimum output", async () => {
    const result = await desk().run("swap", { token: SAUCE, hbar: 2, venue: "v1" });
    expect(result.ok).toBe(false);
    expect(result.output).toContain("min_tokens_out");
  });
});

describe("reporter", () => {
  const memo = { decision: "reject", findings: [{ code: "wipe_key", evidence: [1] }], venue: null, tokens_out: null, answer_units: null, allocation: null, text: "It can be wiped." };

  it("asks for the memo's text before its decision, since a strict tool call is written in the schema's order", () => {
    const fields = Object.keys(strictSchema(memoSchema).properties as Record<string, unknown>);
    expect(fields[0]).toBe("text");
    expect(fields.slice(1)).toEqual(["decision", "findings", "venue", "tokens_out", "answer_units", "allocation"]);
  });

  it("files the memo and ends the job", async () => {
    const result = await desk().run("reporter", memo, vetJob(), [evidenceItem(1, "powers", { token: SAUCE })]);
    expect(result).toMatchObject({ ok: true, final: true });
    expect(read(result)).toEqual(memo);
  });

  it("refuses a memo that cites evidence that does not exist, and leaves the job open", async () => {
    const result = await desk().run("reporter", memo, vetJob(), []);
    expect(result).toMatchObject({ ok: false, final: false });
    expect(result.output).toContain("no evidence item E1");
  });

  it("refuses a decision outside the fixed set", async () => {
    const result = await desk().run("reporter", { ...memo, decision: "maybe" }, executionJob());
    expect(result.ok).toBe(false);
  });
});

describe("the tools port", () => {
  it("fails loudly for a role with no tool", async () => {
    await expect(desk().run("astrologer", {})).rejects.toThrow("no tool for role astrologer");
  });
});

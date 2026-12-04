import { describe, expect, it } from "vitest";
import type { ToolResult } from "../../engine/ports";
import { fakeWorlds, reviewJob, roleMind, SAUCE, SAUCE_POOL, sauceToken, TEST_LIMITS, viewOf, type FakeToken } from "../testing";
import { consensusOf, secondsOf } from "../when";
import { DeskTools } from "./index";

/** Since the purchase the pool's HBAR halved and its tokens stayed: price and HBAR both down 50%. */
const halved: FakeToken = { ...sauceToken, past: { ...sauceToken.pool, hbarTinybars: "15092083333764" } };

function run(input: unknown, tokens: Record<string, FakeToken> = { [SAUCE]: halved }): Promise<ToolResult> {
  const tools = new DeskTools(fakeWorlds(tokens).worlds, TEST_LIMITS);
  return tools.run(roleMind("history"), input, viewOf(reviewJob()));
}

const read = (result: ToolResult): Record<string, unknown> => JSON.parse(result.output) as Record<string, unknown>;

describe("history", () => {
  it("returns the pool then and now, and how far the price and the HBAR have fallen", async () => {
    const result = await run({ token: SAUCE, since: "2026-11-20T14:05:00Z" });
    expect(result).toMatchObject({ ok: true, final: false });
    expect(read(result)).toEqual({
      token: SAUCE,
      decimals: 6,
      then: { block: 1, timestamp: consensusOf(secondsOf("2026-11-20T14:05:00Z") ?? 0), pool: { account: SAUCE_POOL, hbar_tinybars: "15092083333764", token_units: "4290517791946" } },
      now: { pool: { account: SAUCE_POOL, hbar_tinybars: "7546041666882", token_units: "4290517791946" } },
      price_drop_pct: 50,
      hbar_drain_pct: 50,
    });
  });

  it("refuses a time it cannot read, one after the job's moment and one too far back", async () => {
    expect(read(await run({ token: SAUCE, since: "Nov 20" }))).toEqual({ error: expect.stringMatching(/^since must be an ISO 8601 time/) });
    expect(read(await run({ token: SAUCE, since: "2026-12-31T00:00:00Z" }))).toEqual({ error: expect.stringMatching(/^since must be before now, which is 2026-12-0/) });
    expect(read(await run({ token: SAUCE, since: "2026-09-01T00:00:00Z" }))).toEqual({ error: expect.stringMatching(/at most 60 days before now/) });
  });

  it("answers with no change when the token has no pool", async () => {
    expect(read(await run({ token: "0.0.777", since: "2026-11-20T14:05:00Z" }))).toMatchObject({ decimals: null, now: { pool: null }, price_drop_pct: null, hbar_drain_pct: null });
  });
});

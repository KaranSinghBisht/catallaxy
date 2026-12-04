import { z } from "zod";
import { hbar } from "../../engine/money";
import { tokenId, VENUES } from "../types";
import { answer, defineTool } from "./tool";

export const depth = defineTool({
  role: "depth",
  description:
    "Quotes a buy on SaucerSwap: how many of a token (in its smallest units) the given amount of HBAR buys right " +
    "now on venue v1 or v2. For v1 it also returns the pool's account and reserves (HBAR in tinybars; " +
    "1 HBAR = 100,000,000 tinybars). tokens_out is null when the venue has no pool for the token. A V1 pool is a " +
    "constant-product pool (HBAR reserve × token reserve stays the same through a swap) that keeps 0.3% of the amount put in.",
  input: z.object({
    token: tokenId,
    hbar: z.number().positive().max(1_000_000).describe("How much HBAR to quote for, in HBAR (not tinybars)"),
    venue: z.enum(VENUES),
  }),
  async run(input, { facts }) {
    const tinybars = BigInt(hbar(input.hbar));
    const out = await facts.quote(input.venue, input.token, tinybars);
    const quote = {
      token: input.token,
      venue: input.venue,
      hbar_in_tinybars: String(tinybars),
      tokens_out: out === null ? null : String(out),
    };
    if (input.venue === "v2") return answer(quote);
    const pool = await facts.pool(input.token);
    return answer({ ...quote, pool: { account: pool.pool, hbar_tinybars: pool.hbarTinybars, token_units: pool.tokenUnits } });
  },
});

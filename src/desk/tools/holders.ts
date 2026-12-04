import { z } from "zod";
import { tokenId } from "../types";
import { answer, defineTool, refuse } from "./tool";

/** The tool's result is bounded by design; it says how many holders it left out. */
export const TOP_HOLDERS = 10;

export const holders = defineTool({
  role: "holders",
  description:
    `Lists a token's largest holders from the mirror node (GET /api/v1/tokens/{id}/balances): up to ${TOP_HOLDERS} ` +
    "accounts that each hold at least 1% of total supply, largest first, with balance (smallest units) and percent " +
    "of supply. Accounts are not labelled: a holder may be a person, a contract or a liquidity pool.",
  input: z.object({ token: tokenId }),
  async run(input, { facts }) {
    const token = await facts.token(input.token);
    if (token === null) return refuse(`no such token: ${input.token}`);
    const all = await facts.holders(input.token);
    return answer({
      token: input.token,
      total_supply: token.total_supply,
      holders_with_1pct_or_more: all.length,
      top: all.slice(0, TOP_HOLDERS),
    });
  },
});

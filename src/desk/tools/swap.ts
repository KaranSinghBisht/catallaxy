import { z } from "zod";
import { hbar } from "../../engine/money";
import { checkSwap, DEFAULT_LIMITS, spentTinybars } from "../guardrails";
import { TradeFailed } from "../trader";
import { tokenId, VENUES, type SwapReceipt } from "../types";
import { defineTool, receipt as answerReceipt, refuse } from "./tool";

const text = (value: bigint | null): string | null => (value === null ? null : String(value));

export const swap = defineTool({
  role: "swap",
  description:
    "Buys a token with HBAR from the desk account on SaucerSwap venue v1 or v2. min_tokens_out (smallest units) " +
    "is required: the swap fails rather than deliver less. The desk's limits, enforced in code: one swap spends at " +
    `most ${DEFAULT_LIMITS.maxHbarPerAction} HBAR and never more than the job's budget, and min_tokens_out must be ` +
    `no more than the current quote for this amount on this venue and no less than ${100 - DEFAULT_LIMITS.maxSlippageBp / 100}% ` +
    "of it, so take it from a quote for the same amount and venue. A swap that breaks a limit is refused with the " +
    "reason. Returns a receipt with the amount received.",
  input: z.object({
    token: tokenId,
    hbar: z.number().positive().describe("How much HBAR to spend, in HBAR (not tinybars)"),
    venue: z.enum(VENUES),
    min_tokens_out: z
      .string()
      .regex(/^\d+$/)
      .describe("The least you accept of the token, in its smallest units, digits only"),
  }),
  async run(input, { job, facts, trader, limits, evidence }) {
    const tinybars = BigInt(hbar(input.hbar));
    const minOut = BigInt(input.min_tokens_out);
    // Both venues are quoted just before sending, so the receipt shows what the best price was.
    const quotes = { v1: await facts.quote("v1", input.token, tinybars), v2: await facts.quote("v2", input.token, tinybars) };
    const order = { token: input.token, venue: input.venue, tinybars, minOut };
    const check = checkSwap(order, job, limits, spentTinybars(evidence), quotes[input.venue]);
    if (!check.ok) return refuse(check.reason);
    try {
      const fill = await trader.buy(input.venue, input.token, tinybars, minOut);
      const receipt: SwapReceipt = {
        token: input.token,
        venue: input.venue,
        hbar_in_tinybars: String(tinybars),
        min_tokens_out: String(minOut),
        tokens_out: String(fill.tokensOut),
        quotes: { v1: text(quotes.v1), v2: text(quotes.v2) },
        transaction: fill.transactionId,
      };
      return answerReceipt(receipt);
    } catch (error) {
      if (error instanceof TradeFailed) return refuse(`the swap failed: ${error.reason}`);
      throw error;
    }
  },
});

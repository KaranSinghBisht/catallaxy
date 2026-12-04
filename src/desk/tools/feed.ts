import { z } from "zod";
import { feedCheck, FEEDS, type FeedReading } from "../feeds";
import { tokenId } from "../types";
import { answer, defineTool, refuse } from "./tool";

const hours = (seconds: number): number => Math.round((seconds / 3_600) * 100) / 100;
const decimal = (value: number): string => value.toPrecision(8);

function shown(reading: FeedReading, moment: number) {
  return {
    pair: reading.pair,
    price: decimal(Number(reading.answer) / 10 ** reading.decimals),
    updated: new Date(reading.updatedAt * 1_000).toISOString(),
    age_hours: hours(Math.max(0, moment - reading.updatedAt)),
  };
}

export const feed = defineTool({
  role: "feed",
  description:
    "Checks a token's price on its SaucerSwap V1 pool against Chainlink's price feeds on Hedera, as of the job's " +
    "moment. The feed is the one the token's symbol claims (LINK[hts] is priced by LINK/USD, WETH[hts] by ETH/USD, " +
    "HBARX by Stader's HBARX/HBAR exchange rate), converted to HBAR with the HBAR/USD feed. Returns each feed's price, " +
    "when it last updated and its age in hours, the token's price in HBAR by the oracle and by the pool's reserves, " +
    "and gap_pct: how far the pool's price is from the oracle's, in percent (positive: the pool asks more). A large " +
    "gap means the pool's price cannot be trusted, or the token is not what its symbol claims. Refuses for a token " +
    "no feed covers.",
  input: z.object({ token: tokenId }),
  async run(input, { job, facts }) {
    const token = await facts.token(input.token);
    if (token === null) return refuse(`no such token: ${input.token}`);
    const check = await feedCheck(facts, job.network, input.token);
    if (check === null) {
      return refuse(`no Chainlink feed on Hedera ${job.network} covers ${token.symbol} (${input.token}); feeds there: ${Object.keys(FEEDS[job.network]).join(", ")}`);
    }
    const moment = await facts.moment();
    return answer({
      token: input.token,
      symbol: token.symbol,
      at: new Date(moment * 1_000).toISOString(),
      feeds: check.readings.map((reading) => shown(reading, moment)),
      oracle_hbar_per_token: decimal(check.oracleHbar),
      pool_hbar_per_token: check.poolHbar === null ? null : decimal(check.poolHbar),
      gap_pct: check.gapBp === null ? null : check.gapBp / 100,
      note: check.poolHbar === null ? "the token has no SaucerSwap V1 pool against HBAR, so there is no pool price to compare" : undefined,
    });
  },
});

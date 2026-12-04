import { memoSchema } from "../types";
import { answer, defineTool, refuse } from "./tool";

export const reporter = defineTool({
  role: "reporter",
  description:
    "Files the desk's memo and ends the job. decision: approve or reject a brief that asks for a trade, for " +
    "liquidity or for a move the client must sign (approve: the trade made and any liquidity added, or the move " +
    "proposed or left to stand; reject: none made, or the waiting move cancelled), report " +
    "for a brief that asks a question, keep, reduce or exit for a held position under review, place for cash to " +
    "put to work. findings: the problems found, each with the numbers of the evidence items (E1, E2, …) that show " +
    "it. venue and tokens_out: for a trade that was made, where and how many tokens (smallest units) were " +
    "received; otherwise null. answer_units: the number a question asks for, in the token's smallest units; " +
    "otherwise null. allocation: for cash to place, the split in whole percent by pool ID, with cash for what " +
    "stays unplaced, adding up to 100 (a pool at 0% is ignored); otherwise null. text: the memo for the client.",
  input: memoSchema,
  async run(input, { evidence }) {
    const cited = [...input.findings.flatMap((finding) => finding.evidence), ...(input.allocation ?? []).flatMap((part) => part.evidence)];
    const missing = cited.find((n) => n > evidence.length);
    if (missing !== undefined) return refuse(`there is no evidence item E${missing}`);
    return answer(input, true);
  },
});

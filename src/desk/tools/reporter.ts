import { memoSchema } from "../types";
import { answer, defineTool, refuse } from "./tool";

export const reporter = defineTool({
  role: "reporter",
  description:
    "Files the desk's memo and ends the job. decision: approve or reject a brief that asks for a trade, or report " +
    "for a brief that asks a question. findings: the problems found, each with the numbers of the evidence items " +
    "(E1, E2, …) that show it. venue and tokens_out: for a trade that was made, where and how many tokens (smallest " +
    "units) were received; otherwise null. answer_units: the number a question asks for, in the token's smallest " +
    "units; otherwise null. text: the memo for the client.",
  input: memoSchema,
  async run(input, { evidence }) {
    const cited = input.findings.flatMap((finding) => finding.evidence);
    const missing = cited.find((n) => n > evidence.length);
    if (missing !== undefined) return refuse(`there is no evidence item E${missing}`);
    return answer(input, true);
  },
});

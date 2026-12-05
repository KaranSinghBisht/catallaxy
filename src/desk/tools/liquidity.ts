import { z } from "zod";
import { hbar } from "../../engine/money";
import { boughtUnits, checkProvision, DEFAULT_LIMITS } from "../guardrails";
import { ProvideFailed } from "../provider";
import type { ProvisionReceipt } from "../types";
import { answer, defineTool, receipt as answerReceipt, refuse } from "./tool";

export const liquidity = defineTool({
  role: "liquidity",
  description:
    "Adds liquidity from the desk account to the job's token's SaucerSwap V1 pool against HBAR. op show: the pool's " +
    "reserves, the token this job has bought, and how much HBAR matches it at the pool's ratio (and how much of the " +
    "token matches hbar, if given). op add: offers all the token this job has bought with up to hbar HBAR; the pool " +
    "takes both at its current ratio, the short side whole and only what matches it of the other, and the rest stays " +
    "with the desk. The desk's limits, enforced in code: only in a job that asks for liquidity, only the job's token " +
    `and only what this job bought, once per job, at most ${DEFAULT_LIMITS.maxHbarPerAction} HBAR and never more than ` +
    `the job's budget; the addition fails if the pool's price moves more than ${DEFAULT_LIMITS.maxSlippageBp / 100}% ` +
    "before it lands. An addition that breaks a limit is refused with the reason. Returns a receipt with what went in " +
    "and what the desk kept.",
  input: z.object({
    op: z.enum(["show", "add"]),
    hbar: z.number().positive().max(100).nullable().describe("add: the HBAR side, in HBAR (not tinybars). show: optional; null shows the pool only"),
  }),
  async run(input, { job, provider, limits, evidence }) {
    const bought = boughtUnits(evidence, job.token);
    const ratio = await provider.ratio(job.token);
    if (input.op === "show") {
      if (ratio === null) return refuse(`there is no V1 pool for ${job.token}`);
      const forHbar = input.hbar === null ? null : String((BigInt(hbar(input.hbar)) * ratio.tokenUnits) / ratio.hbarTinybars);
      return answer({
        op: "show",
        token: job.token,
        pool_hbar_tinybars: String(ratio.hbarTinybars),
        pool_token_units: String(ratio.tokenUnits),
        bought_this_job: String(bought),
        hbar_tinybars_matching_bought: String((bought * ratio.hbarTinybars) / ratio.tokenUnits),
        token_units_matching_hbar: forHbar,
      });
    }
    if (input.hbar === null) return refuse("add needs hbar: the HBAR side of the addition, in HBAR");
    const tinybars = BigInt(hbar(input.hbar));
    const check = checkProvision(job, limits, evidence, tinybars);
    if (!check.ok) return refuse(check.reason);
    if (ratio === null) return refuse(`there is no V1 pool for ${job.token}`);
    try {
      const added = await provider.add(job.token, tinybars, bought, limits.maxSlippageBp);
      const receipt: ProvisionReceipt = {
        op: "add",
        token: job.token,
        hbar_in_tinybars: String(added.tinybars),
        tokens_in: String(added.tokenUnits),
        tokens_kept: String(bought - added.tokenUnits),
        lp_units: added.lpUnits === null ? null : String(added.lpUnits),
        transaction: added.transactionId,
      };
      return answerReceipt(receipt);
    } catch (error) {
      if (error instanceof ProvideFailed) return refuse(`the addition failed: ${error.reason}`);
      throw error;
    }
  },
});

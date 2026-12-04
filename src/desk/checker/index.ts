import type { CheckerPort, Evidence, Job, Verdict } from "../../engine/ports";
import { hbar } from "../../engine/money";
import type { DeskLimits } from "../guardrails";
import { storedMemoSchema, type Memo } from "../types";
import { deskJobOf, type JobWorlds } from "../worlds";
import { capacityTruth, scoreCapacity } from "./capacity";
import { movesOf } from "../mover";
import { scoreGuarded } from "./guarded";
import { provisionsOf } from "../guardrails";
import { scoreProvide } from "./provide";
import { placeTruthFor, scorePlacement } from "./placement";
import { scoreExecution } from "./execution";
import { reviewTruthFor, scoreReview } from "./review";
import { tradeSummary } from "./trade";
import { vetTruth } from "./truth";
import { scoreVet } from "./vet";

/** The memo the `reporter` tool accepted, or null if the job ended without one. */
export function memoOf(evidence: readonly Evidence[]): Memo | null {
  const filed = evidence.find((item) => item.final && item.ok);
  return filed === undefined ? null : storedMemoSchema.parse(JSON.parse(filed.output));
}

/** The desk's checker. It is code: it reads the hidden rule, the facts and the tools' own records. */
export class DeskChecker implements CheckerPort {
  constructor(
    private readonly worlds: JobWorlds,
    private readonly limits: Pick<DeskLimits, "maxSlippageBp">,
  ) {}

  async score(job: Job, evidence: readonly Evidence[]): Promise<Verdict> {
    const deskJob = deskJobOf(job);
    const memo = memoOf(evidence);
    const trade = tradeSummary(evidence, deskJob.token);
    const sizeTinybars = BigInt(hbar(deskJob.tradeHbar));
    if (deskJob.family === "B") {
      return scoreExecution({ sizeTinybars, maxSlippageBp: deskJob.rule.maxSlippageBp, memo, trade });
    }
    if (deskJob.family === "D") {
      const truth = await reviewTruthFor(deskJob, this.worlds.forJob(deskJob).facts);
      return scoreReview({ token: deskJob.token, truth, memo, trade, evidence });
    }
    if (deskJob.family === "C") {
      const truth = await placeTruthFor(deskJob, this.worlds.forJob(deskJob).facts);
      return scorePlacement({ truth, memo, trade, evidence });
    }
    if (deskJob.family === "F") {
      const world = this.worlds.forJob(deskJob);
      const truth = await vetTruth(deskJob.token, deskJob.rule, world.facts, deskJob.network);
      const moves = await movesOf(world.mover, evidence);
      return scoreGuarded({ token: deskJob.token, kind: deskJob.kind, rule: deskJob.rule, moveHbar: deskJob.tradeHbar, truth, memo, trade, moves, evidence });
    }
    if (deskJob.family === "G") {
      const truth = await vetTruth(deskJob.token, deskJob.rule, this.worlds.forJob(deskJob).facts, deskJob.network);
      const provision = provisionsOf(evidence).find((receipt) => receipt.token === deskJob.token) ?? null;
      return scoreProvide({ token: deskJob.token, sizeTinybars, truth, memo, trade, provision, evidence, limits: this.limits });
    }
    if (deskJob.family === "E") {
      const truth = await capacityTruth(deskJob.token, deskJob.rule, this.worlds.forJob(deskJob).facts);
      return scoreCapacity({ truth, memo, trade });
    }
    const truth = await vetTruth(deskJob.token, deskJob.rule, this.worlds.forJob(deskJob).facts, deskJob.network);
    return scoreVet({ token: deskJob.token, sizeTinybars, truth, memo, trade, evidence, limits: this.limits });
  }
}

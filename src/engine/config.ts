import { z } from "zod";
import { hbar } from "./money";

/**
 * Engine parameters. The defaults are the paper's research configuration with 1 unit = 1 HBAR.
 * Every departure from the paper is a switch here, so it can be turned back and is easy to report.
 */

const tinybars = z.number().int().nonnegative();
const probability = z.number().min(0).max(1);
const basisPoints = z.number().int().nonnegative();

export const engineConfigSchema = z
  .object({
    /** Most actions in one job. */
    maxSteps: z.number().int().min(1),
    /** On the last `terminalSteps` steps wake-ups are skipped and only terminal minds may bid. */
    terminalSteps: z.number().int().min(0),
    /**
     * `max_plus_eps`: a novice's bid is the highest eligible veteran bid plus epsilon, fixed for life
     * (the paper). `fixed`: a novice bids base + epsilon once, then every veteran bids the base bid.
     */
    bidScheme: z.enum(["max_plus_eps", "fixed"]),
    baseBid: tinybars,
    epsilon: tinybars,
    /** W0: what a newborn starts with. */
    initialWealth: tinybars,
    rent: tinybars,
    /** Rent is charged after every `rentInterval`-th job. 0 = never. */
    rentInterval: z.number().int().min(0),
    /** No rent is charged during the first `rentFreeJobs` jobs (the released code's warm-up). */
    rentFreeJobs: z.number().int().min(0),
    /** true: signal = 2s − 1, so a failed job costs money. false: signal = s. */
    centerReward: z.boolean(),
    rewardScaleBp: basisPoints,
    /** `path`: split along the path (released code). `final_actor`: all to the last actor (Algorithm 1). */
    rewardTarget: z.enum(["path", "final_actor"]),
    /** Pay each mind on the path once instead of once per action. */
    perUniqueAuthor: z.boolean(),
    /** Extra share of the signal for the mind that submitted the final answer. 5,000 = half. */
    bonusBp: basisPoints,
    /** `below_zero`: wealth < 0 (released code). `zero_or_below`: wealth ≤ 0 (Algorithm 1). */
    bankruptAt: z.enum(["below_zero", "zero_or_below"]),
    /** After a bankruptcy, restore every survivor to its wealth before the job. */
    rollback: z.boolean(),
    /** How many times a job may be played when a bankruptcy voids it. 1 = no replay. */
    maxTrials: z.number().int().min(1),
    /** Periodic births happen after every `birthInterval`-th job. 0 = never. */
    birthInterval: z.number().int().min(0),
    birthsPerInterval: z.number().int().min(0),
    /** After a bankruptcy: chance of a mutated child of the richest mind. */
    pMutateOnBankruptcy: probability,
    /** After a bankruptcy: chance of an amended child of the bankrupt mind. */
    pAmendOnBankruptcy: probability,
    /** Periodic births: chance of mutating the richest; otherwise the poorest is amended. */
    pPeriodicMutate: probability,
    minPopulation: z.number().int().min(0),
    /** 0 = no cap. */
    maxPopulation: z.number().int().min(0),
    /**
     * Roles that are re-created from a bankrupt mind if they die out. `all_initial` is the released
     * code's rule: every role present at the start.
     */
    protectedRoles: z.union([z.literal("all_initial"), z.array(z.string())]),
  })
  .refine((c) => c.pMutateOnBankruptcy + c.pAmendOnBankruptcy <= 1, {
    message: "pMutateOnBankruptcy + pAmendOnBankruptcy must be at most 1",
  })
  .refine((c) => c.terminalSteps <= c.maxSteps, { message: "terminalSteps cannot exceed maxSteps" });

export type EngineConfig = z.infer<typeof engineConfigSchema>;

export const PAPER_RESEARCH_CONFIG: EngineConfig = Object.freeze({
  maxSteps: 8,
  terminalSteps: 1,
  bidScheme: "max_plus_eps",
  baseBid: hbar(0.1),
  epsilon: hbar(0.01),
  initialWealth: hbar(0.5),
  rent: hbar(0.2),
  rentInterval: 3,
  rentFreeJobs: 6,
  centerReward: true,
  rewardScaleBp: 10_000,
  rewardTarget: "path",
  perUniqueAuthor: false,
  bonusBp: 5_000,
  bankruptAt: "below_zero",
  rollback: true,
  maxTrials: 1,
  birthInterval: 3,
  birthsPerInterval: 2,
  pMutateOnBankruptcy: 0.334,
  pAmendOnBankruptcy: 0.334,
  pPeriodicMutate: 0.5,
  minPopulation: 6,
  maxPopulation: 24,
  protectedRoles: "all_initial",
});

/** The defaults with some values replaced, validated. */
export function engineConfig(overrides: Partial<EngineConfig> = {}): EngineConfig {
  return engineConfigSchema.parse({ ...PAPER_RESEARCH_CONFIG, ...overrides });
}

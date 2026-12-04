import { z } from "zod";

/** The desk's vocabulary: jobs, hidden rules, memos. */

export const tokenId = z
  .string()
  .regex(/^0\.0\.\d+$/, "a token ID looks like 0.0.1234")
  .describe("A Hedera token ID, for example 0.0.1234");

/** A point in time a job's facts are read at, so anyone can re-read the same facts later. */
export const snapshotSchema = z.object({
  /** Block number, for contract reads. */
  block: z.number().int().positive(),
  /** Consensus timestamp "seconds.nanoseconds", for mirror-node reads. */
  timestamp: z.string().regex(/^\d+\.\d{9}$/),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const FINDING_CODES = [
  "freeze_key",
  "wipe_key",
  "pause_key",
  "kyc_key",
  "custom_fee",
  "low_liquidity",
  "holder_concentration",
] as const;
export type FindingCode = (typeof FINDING_CODES)[number];

/** Family D's red flags: what has gone wrong with a held position since it was bought, or what selling it would cost. */
export const REVIEW_CODES = ["price_drop", "liquidity_drain", "price_impact"] as const;
export type ReviewCode = (typeof REVIEW_CODES)[number];

export const KEY_POWERS = ["freeze", "wipe", "pause", "kyc"] as const;
export type KeyPower = (typeof KEY_POWERS)[number];

/** Family A's hidden rule: the brief's conditions in a form a program can check. `null` = not a condition. */
export const vetRuleSchema = z.object({
  /** Powers over holders that nobody may have. */
  forbidKeys: z.array(z.enum(KEY_POWERS)),
  /** The most a transfer may be charged, in basis points of the amount. Any fixed fee breaks a limit. */
  maxFeeBp: z.number().int().min(0).nullable(),
  /** The least HBAR the SaucerSwap V1 pool must hold. */
  minPoolHbar: z.number().min(0).nullable(),
  /** The largest share of supply one account, other than that pool, may hold, in percent (1 or more). */
  maxHolderPct: z.number().min(1).max(100).nullable(),
});
export type VetRule = z.infer<typeof vetRuleSchema>;

/** Family E's hidden rule: the most price impact one sale on SaucerSwap V1 may have, in basis points. */
export const capacityRuleSchema = z.object({ maxImpactBp: z.number().int().min(10).max(1_000) });
export type CapacityRule = z.infer<typeof capacityRuleSchema>;

/** Family D's hidden rule, in whole percent. `null` = not a condition; a brief sets at least one. */
export const reviewRuleSchema = z
  .object({
    /** Exit if the token's price in HBAR on SaucerSwap V1 has fallen more than this since the purchase. */
    exitDropPct: z.number().int().min(1).max(95).nullable(),
    /** Otherwise reduce if the V1 pool has lost more than this share of its HBAR since the purchase, */
    reduceDrainPct: z.number().int().min(1).max(95).nullable(),
    /** or if selling the whole position in one V1 swap now would move the price more than this. */
    reduceImpactPct: z.number().int().min(1).max(50).nullable(),
  })
  .refine((rule) => rule.exitDropPct !== null || rule.reduceDrainPct !== null || rule.reduceImpactPct !== null, "a review needs at least one condition");
export type ReviewRule = z.infer<typeof reviewRuleSchema>;

/** A held position: how many of the token's smallest units, and when it was bought (ISO 8601 in UTC, to the second). */
export const positionSchema = z.object({
  units: z.string().regex(/^\d+$/),
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
});

const jobBase = {
  id: z.string().regex(/^[A-Za-z0-9-]{1,40}$/),
  /** What the minds read. Drafted ahead of time and approved by the builder; never generated while minds work. */
  brief: z.string().min(10).max(600),
  token: tokenId,
  /** The HBAR to spend if the trade goes ahead. */
  tradeHbar: z.number().positive().max(100),
  /** Where the token lives. */
  network: z.enum(["testnet", "mainnet"]),
  /** Set for a recorded job: facts are read as of this moment and the trade is a dry run. */
  snapshot: snapshotSchema.nullable(),
};

export const deskJobSchema = z.discriminatedUnion("family", [
  z.object({ ...jobBase, family: z.literal("A"), rule: vetRuleSchema }),
  z.object({ ...jobBase, family: z.literal("B"), rule: z.object({ maxSlippageBp: z.number().int().min(1).max(200) }) }),
  /** A question about market depth. Always recorded at a block, and never a trade. */
  z.object({ ...jobBase, family: z.literal("E"), rule: capacityRuleSchema }),
  /** A review of a held position: keep, reduce or exit. Always recorded at a block, and never a trade. */
  z.object({ ...jobBase, family: z.literal("D"), position: positionSchema, rule: reviewRuleSchema }),
]);
export type DeskJob = z.infer<typeof deskJobSchema>;

export const VENUES = ["v1", "v2"] as const;
export type Venue = (typeof VENUES)[number];

/** The Reporter's structured answer. Field names are part of the tool's schema, so they stay in snake case. */
export const memoSchema = z.object({
  decision: z
    .enum(["approve", "reject", "report", "keep", "reduce", "exit"])
    .describe(
      "approve: the brief's conditions hold and the job was carried out. reject: they do not. report: the brief asks a question, answer_units answers it, and nothing is traded. " +
        "keep, reduce or exit: the verdict on a held position the brief asks you to review; nothing is traded.",
    ),
  findings: z
    .array(
      z.object({
        code: z.enum([...FINDING_CODES, ...REVIEW_CODES]),
        evidence: z.array(z.number().int().positive()).max(8).describe("Numbers of the evidence items that show it: 1 for E1, 2 for E2"),
      }),
    )
    .max(8)
    .describe("Each condition of the brief that is broken, or each red flag a review finds. Empty if none is."),
  /** For a job that trades: where, and how many tokens (smallest units) were received. */
  venue: z.enum(VENUES).nullable().describe("Where the trade was made, or null if no trade was made"),
  tokens_out: z
    .string()
    .regex(/^\d+$/)
    .nullable()
    .describe("Tokens received in the trade, in the token's smallest units, digits only; null if no trade was made"),
  answer_units: z
    .string()
    .regex(/^\d+$/)
    .nullable()
    .describe("For a brief that asks how many tokens: the answer in the token's smallest units, digits only; otherwise null"),
  text: z.string().max(1_500).describe("The memo for the client, at most 1,500 characters"),
});
export type Memo = z.infer<typeof memoSchema>;

/** What the `swap` tool writes after a trade. The checker reads it; a mind cannot write one. */
const digits = z.string().regex(/^\d+$/);
export const swapReceiptSchema = z.object({
  token: tokenId,
  venue: z.enum(VENUES),
  hbar_in_tinybars: digits,
  min_tokens_out: digits,
  tokens_out: digits,
  /** Both venues' quotes for this size, read just before sending. `null` = no pool there. */
  quotes: z.object({ v1: digits.nullable(), v2: digits.nullable() }),
  /** `null` for a dry run. */
  transaction: z.string().nullable(),
});
export type SwapReceipt = z.infer<typeof swapReceiptSchema>;

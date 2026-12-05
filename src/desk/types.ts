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
  "feed_gap",
  "feed_stale",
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
  /**
   * The most the V1 pool's price may differ from Chainlink's, in basis points either way (src/desk/feeds.ts).
   * Optional, so that job files drafted before it parse, and serialise, as they were committed.
   */
  maxGapBp: z.number().int().min(1).nullable().optional(),
  /** The oldest Chainlink's feeds may be at the job's moment, in hours. Optional, as above. */
  maxFeedAgeHours: z.number().positive().nullable().optional(),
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

/** A pool DeFiLlama tracks on Hedera, as listed in a placement job. Its yield is read for the job's date. */
export const yieldPoolSchema = z.object({
  /** DeFiLlama's pool ID. */
  pool: z.string().regex(/^[A-Za-z0-9-]{8,80}$/),
  project: z.string().min(1).max(40),
  symbol: z.string().min(1).max(40),
  /** The pool's tokens as Hedera IDs (WHBAR stands for HBAR). */
  tokens: z.array(tokenId).min(1).max(4),
  /** "multi": the pool holds two tokens, so it carries impermanent loss. */
  exposure: z.enum(["single", "multi"]),
});
export type YieldPool = z.infer<typeof yieldPoolSchema>;

/** Family C's hidden rule: which pools the brief allows and how the cash may be split. `null` = not a condition. */
export const placeRuleSchema = z.object({
  /** The least a pool must hold, in US dollars, on the job's date. */
  minTvlUsd: z.number().int().min(1).nullable(),
  /** No pool with a token whose issuer can freeze holders. */
  noFreeze: z.boolean(),
  /** Count only the yield paid in fees or interest, not in reward tokens. */
  feesOnly: z.boolean(),
  /** Single-token pools only: no impermanent loss. */
  singleOnly: z.boolean(),
  /** The most that may go into one pool, in whole percent. */
  maxPoolPct: z.number().int().min(10).max(100).nullable(),
  /** The least that must stay as cash, in whole percent. */
  minCashPct: z.number().int().min(1).max(90).nullable(),
});
export type PlaceRule = z.infer<typeof placeRuleSchema>;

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
  /**
   * Where to place cash for yield, among the pools listed. Always recorded at a block, and never a trade:
   * the answer is a plan. `token` is WHBAR, standing for the HBAR being placed.
   */
  z.object({ ...jobBase, family: z.literal("C"), cashHbar: z.number().int().positive().max(1_000_000), pools: z.array(yieldPoolSchema).min(1).max(25), rule: placeRuleSchema }),
  /**
   * A guarded move: `tradeHbar` is more than the desk may move without the client's signature. `propose`:
   * if the token passes the rule, approve and propose the move as a payment from the client that waits
   * for the client's signature; if not, reject and propose nothing. `pending`: such a payment is waiting
   * when the job starts; approve and let it stand if the token passes the rule, reject and cancel it if
   * not. Never a swap.
   */
  z.object({ ...jobBase, family: z.literal("F"), kind: z.enum(["propose", "pending"]), rule: vetRuleSchema }),
  /**
   * Provide liquidity: if the token passes the rule, buy it with `tradeHbar` and add what was bought with
   * up to `tradeHbar` more to its SaucerSwap V1 pool against HBAR. If not, buy nothing and say why.
   */
  z.object({ ...jobBase, family: z.literal("G"), rule: vetRuleSchema }),
]);
export type DeskJob = z.infer<typeof deskJobSchema>;

export const VENUES = ["v1", "v2"] as const;
export type Venue = (typeof VENUES)[number];

/** The Reporter's structured answer. Field names are part of the tool's schema, so they stay in snake case. */
/** One part of a placement: a pool by its DeFiLlama ID, or "cash" for what stays unplaced. */
export const allocationSchema = z.object({
  pool: z.string().regex(/^(?:cash|[A-Za-z0-9-]{8,80})$/).describe('A pool\'s DeFiLlama ID as the yields tool shows it, or "cash"'),
  pct: z.number().int().min(0).max(100).describe("Whole percent of the cash; a part at 0% is ignored"),
  evidence: z.array(z.number().int().positive()).max(8).describe("Numbers of the evidence items that show this pool's yield"),
});
export type AllocationPart = z.infer<typeof allocationSchema>;

// `text` comes first: a strict tool call is written in the schema's order, and with the decision first the
// model decided before it reasoned. In run-2, 18 of the 31 memos that rejected what should have been approved
// said in their own text that the brief's conditions held.
export const memoSchema = z.object({
  text: z
    .string()
    .max(1_500)
    .describe(
      "Written first: check each condition of the brief against the evidence (E1, E2, …), then the memo for the client, " +
        "at most 1,500 characters. The decision and every field after it must agree with it.",
    ),
  decision: z
    .enum(["approve", "reject", "report", "keep", "reduce", "exit", "place"])
    .describe(
      "approve: the brief's conditions hold and the job was carried out: the trade made (and the liquidity added, if asked), or a move for the client to sign proposed or left to stand. " +
        "reject: they do not: nothing bought or added, no move proposed, or the waiting move cancelled. " +
        "report: the brief asks a question, answer_units answers it, and nothing is traded. " +
        "keep, reduce or exit: the verdict on a held position the brief asks you to review; nothing is traded. " +
        "place: the brief asks where to put cash for yield, allocation gives the plan, and nothing is traded.",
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
  allocation: z
    .array(allocationSchema)
    .min(1)
    .max(10)
    .nullable()
    .describe("For a brief that asks where to place cash: the split in whole percent, adding up to 100; otherwise null"),
});
export type Memo = z.infer<typeof memoSchema>;

/** A memo as a trace stores it. Memos filed before `allocation` existed have none. */
export const storedMemoSchema = memoSchema.extend({ allocation: memoSchema.shape.allocation.default(null) });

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

/** What the `liquidity` tool added to a V1 pool. */
export const provisionReceiptSchema = z.object({
  op: z.literal("add"),
  token: tokenId,
  hbar_in_tinybars: digits,
  tokens_in: digits,
  /** What the job bought that the pool did not take: it stays with the desk. */
  tokens_kept: digits,
  /** LP units received; `null` for a dry run, which mints nothing. */
  lp_units: digits.nullable(),
  /** `null` for a dry run. */
  transaction: z.string().nullable(),
});
export type ProvisionReceipt = z.infer<typeof provisionReceiptSchema>;

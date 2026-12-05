import { z } from "zod";

/**
 * The shapes of the published files, as `src/run/files.ts`, `train.ts`, `heldout.ts` and
 * `publish.ts` write them. Everything fetched is parsed with these before it is used. Amounts
 * are integer tinybars; scores are basis points (0 to 10,000).
 */

export const RUN_NAME = /^[a-z0-9-]{1,30}$/;
export const NETWORKS = ["testnet", "mainnet"] as const;
export const networkSchema = z.enum(NETWORKS);
export type Network = z.infer<typeof networkSchema>;

/** The bid rules a run can be played by: the one in the paper's text, and the one in its released code. */
export const BID_SCHEMES = ["max_plus_eps", "fixed"] as const;
export const bidSchemeSchema = z.enum(BID_SCHEMES);
export type BidScheme = z.infer<typeof bidSchemeSchema>;

export const indexEntrySchema = z.object({
  name: z.string().regex(RUN_NAME),
  network: networkSchema,
  model: z.string().nullable(),
  jobsRun: z.number().int().min(0),
  minds: z.number().int().min(0),
  dead: z.number().int().min(0),
  heldout: z.array(z.string()),
  /** The ENS name the run's minds are named under, for a run that has names. */
  ens: z.string().optional(),
  /** The bid rule in the run's founding message, for a run whose replay has been summarised. */
  bidScheme: bidSchemeSchema.optional(),
});
export const indexSchema = z.object({ format: z.literal(1), runs: z.array(indexEntrySchema) });
export type IndexEntry = z.infer<typeof indexEntrySchema>;

/** A job folder as the replay command takes it, such as jobs/sample-3/train. */
export const JOB_DIR = /^jobs(?:\/[a-z0-9][a-z0-9_-]*)+$/;

export const manifestSchema = z.object({
  format: z.literal(1),
  run: z.string().regex(RUN_NAME),
  network: networkSchema,
  files: z.array(z.string()),
  /** The job folders the run was played on, when they are not jobs/train and jobs/heldout. */
  jobs: z.array(z.string().regex(JOB_DIR)).optional(),
  /** The bid rule in the run's founding message, for a run whose replay has been summarised. */
  bidScheme: bidSchemeSchema.optional(),
});
export type Manifest = z.infer<typeof manifestSchema>;

export const deploymentSchema = z.object({
  network: networkSchema,
  house: z.string().optional(),
  desk: z.string().optional(),
  topics: z.object({ jobs: z.string(), steps: z.string(), lineage: z.string() }),
  /** Where the run's minds are named, for a run played with ENS. */
  ens: z.object({ chain: z.literal("sepolia"), parent: z.string().min(1), registry: z.string().optional(), resolver: z.string().optional() }).optional(),
  /** The ERC-8004 entries on Hedera testnet that `npm run identity` gave the run's minds. */
  identity: z
    .object({
      registry: z.string(),
      agents: z.record(z.string(), z.object({ agentId: z.string(), owner: z.string(), transfer: z.string(), ensRecord: z.string().nullable() })),
    })
    .optional(),
});
export type Deployment = z.infer<typeof deploymentSchema>;

export const mindSchema = z.object({
  id: z.string(),
  serial: z.number().int().positive(),
  role: z.string(),
  genome: z.string(),
  bid: z.number().int().nullable(),
  generation: z.number().int().min(0),
  parent: z.string().nullable(),
  method: z.enum(["seed", "mutate", "amend"]),
  terminal: z.boolean(),
});
export type Mind = z.infer<typeof mindSchema>;

export const stateSchema = z.object({
  minds: z.array(mindSchema),
  dead: z.array(mindSchema),
  ledger: z.record(z.string(), z.number().int()),
  jobsRun: z.number().int().min(0),
  nextSerial: z.number().int().positive(),
  initialRoles: z.array(z.string()),
});
export type EconomyState = z.infer<typeof stateSchema>;

export const registryRecordSchema = z.object({
  id: z.string(),
  account: z.string(),
  serial: z.number().int().positive(),
  role: z.string(),
  status: z.enum(["alive", "bankrupt"]),
  bid: z.number().int().nullable(),
  generation: z.number().int().min(0),
  parent: z.string().nullable(),
  method: z.enum(["seed", "mutate", "amend"]),
  genomeHash: z.string(),
});
export const registrySchema = z.array(registryRecordSchema);
export type RegistryRecord = z.infer<typeof registryRecordSchema>;

const stepSchema = z.object({
  step: z.number().int().positive(),
  awake: z.array(z.string()),
  bids: z.record(z.string(), z.number().int()),
  winner: z.string(),
  paidTo: z.string(),
  amount: z.number().int(),
  actionHash: z.string(),
  final: z.boolean(),
});
export type Step = z.infer<typeof stepSchema>;

const evidenceSchema = z.object({
  n: z.number().int().positive(),
  step: z.number().int().positive(),
  mind: z.string(),
  role: z.string(),
  input: z.unknown(),
  output: z.string(),
  ok: z.boolean(),
  final: z.boolean(),
});
export type Evidence = z.infer<typeof evidenceSchema>;

const legSchema = z.object({ account: z.string(), amount: z.number().int() });
export const transferSchema = z.array(legSchema);
export type Transfer = z.infer<typeof transferSchema>;

const deathSchema = z.object({ mind: z.string(), cause: z.enum(["job", "rent"]) });
export type Death = z.infer<typeof deathSchema>;

const birthSchema = z.object({ mind: mindSchema, reason: z.string() });
export type Birth = z.infer<typeof birthSchema>;

export const jobRecordSchema = z.object({
  jobId: z.string(),
  number: z.number().int().min(0),
  mode: z.enum(["train", "test"]),
  end: z.string(),
  steps: z.array(stepSchema),
  evidence: z.array(evidenceSchema),
  finalAuthor: z.string().nullable(),
  verdict: z.object({ scoreBp: z.number().int().min(0).max(10_000), notes: z.array(z.string()) }),
  signal: z.number().int(),
  void: z.boolean(),
  replays: z.number().int().min(0).default(0),
  settlement: z.array(transferSchema),
  rent: z.array(transferSchema),
  transactions: z.array(z.string()),
  deaths: z.array(deathSchema),
  births: z.array(birthSchema),
  wealth: z.record(z.string(), z.number().int()),
});
export type JobRecord = z.infer<typeof jobRecordSchema>;

/** What `train` saves per job. The hidden rule and salt are kept in the file but not read here. */
export const jobFileSchema = z.object({
  job: z.object({
    id: z.string(),
    brief: z.string(),
    family: z.string(),
    token: z.string().optional(),
    network: z.string().optional(),
    tradeHbar: z.number().optional(),
  }),
  record: jobRecordSchema,
  /** One short thought per mind asked at each step, keyed by step number then mind, for runs that record them. */
  thoughts: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});
export type JobFile = z.infer<typeof jobFileSchema>;

export const summarySchema = z.object({
  run: z.string(),
  network: networkSchema,
  model: z.string(),
  jobsPlayed: z.number().int().min(0),
  jobsRunInAll: z.number().int().min(0),
  meanScore: z.number(),
  passed: z.number().int().min(0),
  voided: z.number().int().min(0),
  minds: z.number().int().min(0),
  dead: z.number().int().min(0),
});
export type Summary = z.infer<typeof summarySchema>;

export const heldoutSummarySchema = z.object({
  model: z.string().optional(),
  agent: z.enum(["economy", "single"]).optional(),
  run: z.string(),
  label: z.string(),
  afterTrainingJobs: z.number().int().min(0),
  jobs: z.number().int().positive(),
  completePasses: z.number().int().min(0),
  meanOfPasses: z.number(),
  lowestPass: z.number().nullable(),
  highestPass: z.number().nullable(),
});
export type HeldoutSummary = z.infer<typeof heldoutSummarySchema>;

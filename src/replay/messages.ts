import { z } from "zod";
import { engineConfigSchema } from "../engine/config";
import { BASIS_POINTS } from "../engine/money";
import type { Topic } from "../engine/ports";
import type { TopicEntry } from "./source";

/**
 * The public messages, as a stranger reads them: one schema per kind (the writers are
 * src/engine/messages.ts and src/run/commit.ts), and the sorting of one run's messages out of
 * topics that several runs share.
 */

const id = z.string().min(1).max(80);
const tinybars = z.number().int().nonnegative();
const v1 = z.literal(1);

const stepSchema = z.object({
  v: v1,
  t: z.literal("step"),
  j: id,
  m: z.enum(["train", "test"]),
  s: z.number().int().min(1),
  b: z.record(z.string(), tinybars),
  w: id,
  p: id,
  x: tinybars,
  h: z.string(),
  f: z.boolean(),
});

const birthSchema = z.object({
  v: v1,
  t: z.literal("birth"),
  id,
  a: z.string().min(1),
  n: z.number().int().positive(),
  r: z.string().min(1),
  g: z.number().int().min(0),
  by: id.nullable(),
  how: z.enum(["seed", "mutate", "amend"]),
  why: z.string(),
  j: id.nullable(),
  h: z.string(),
});

const deathSchema = z.object({ v: v1, t: z.literal("death"), id, why: z.enum(["job", "rent"]), j: id });

const resultSchema = z.object({
  v: v1,
  t: z.literal("result"),
  j: id,
  m: z.enum(["train", "test"]),
  s: z.number().int().min(0).max(BASIS_POINTS),
  e: z.enum(["final_answer", "step_limit", "nobody_awake"]),
  void: z.boolean(),
  tx: z.array(z.string()),
});

const openSchema = z.object({
  v: v1,
  t: z.literal("job"),
  j: id,
  f: z.string(),
  k: z.string(),
  n: z.string(),
  at: z.number().int().nullable(),
  brief: z.string(),
  c: z.string(),
});

const ruleSchema = z.object({ v: v1, t: z.literal("rule"), j: id, rule: z.unknown(), salt: z.string() });

const foundSchema = z.object({
  v: v1,
  t: z.literal("found"),
  cfg: engineConfigSchema,
  house: z.number().int(),
  seeds: z.number().int().min(0),
  term: z.array(id),
  /** Founders' bids by ID: runs whose founders had none write it empty. */
  bids: z.record(z.string(), tinybars).default({}),
  /** Founders' bids in founder order, null for none: a final run, whose founders a trained run gave bids. */
  b: z.array(tinybars.nullable()).optional(),
  /** The trained run a final run's founders copy. */
  from: z.string().optional(),
});

const jobsMessage = z.discriminatedUnion("t", [foundSchema, openSchema, resultSchema, ruleSchema]);
const stepsMessage = z.discriminatedUnion("t", [stepSchema]);
const lineageMessage = z.discriminatedUnion("t", [birthSchema, deathSchema]);

/** Where a message sits on its topic, for the report. */
interface Place {
  readonly seq: number;
}

export type StepMsg = z.infer<typeof stepSchema> & Place;
export type BirthMsg = z.infer<typeof birthSchema> & Place;
export type DeathMsg = z.infer<typeof deathSchema> & Place;
export type ResultMsg = z.infer<typeof resultSchema> & Place;
export type OpenMsg = z.infer<typeof openSchema> & Place;
export type RuleMsg = z.infer<typeof ruleSchema> & Place;
export type FoundMsg = z.infer<typeof foundSchema> & Place;
export type JobsMsg = FoundMsg | OpenMsg | ResultMsg | RuleMsg;
export type LineageMsg = BirthMsg | DeathMsg;

export interface RunMessages {
  readonly run: string;
  /** The jobs topic, in order: the founding message, job openings, results and rule reveals. */
  readonly jobs: readonly JobsMsg[];
  readonly steps: readonly StepMsg[];
  readonly lineage: readonly LineageMsg[];
  /** How many messages each topic holds, and how many belong to this run. */
  readonly counts: Readonly<Record<Topic, { readonly total: number; readonly ours: number }>>;
  /** This run's messages that are not in the published format. */
  readonly malformed: readonly string[];
}

const schemas = { jobs: jobsMessage, steps: stepsMessage, lineage: lineageMessage } as const;

function belongsTo(body: unknown, run: string): body is Record<string, unknown> {
  return typeof body === "object" && body !== null && (body as { run?: unknown }).run === run;
}

function issues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".") || "message"}: ${issue.message}`).join("; ");
}

/** One topic's messages for this run, parsed; anything malformed is listed, never dropped quietly. */
function parseTopic<T>(topic: Topic, entries: readonly TopicEntry[], run: string, malformed: string[]) {
  const parsed: (T & Place)[] = [];
  let ours = 0;
  for (const entry of entries) {
    if (!belongsTo(entry.body, run)) continue;
    ours += 1;
    const result = schemas[topic].safeParse(entry.body);
    if (result.success) parsed.push({ ...(result.data as T), seq: entry.sequence });
    else malformed.push(`${topic} #${entry.sequence}: ${issues(result.error)}`);
  }
  return { parsed, count: { total: entries.length, ours } };
}

/** Sorts out one run's messages. Messages without a `run` field (runs before it existed) belong to none. */
export function collectRun(topics: Readonly<Record<Topic, readonly TopicEntry[]>>, run: string): RunMessages {
  const malformed: string[] = [];
  const jobs = parseTopic<JobsMsg>("jobs", topics.jobs, run, malformed);
  const steps = parseTopic<StepMsg>("steps", topics.steps, run, malformed);
  const lineage = parseTopic<LineageMsg>("lineage", topics.lineage, run, malformed);
  return {
    run,
    jobs: jobs.parsed,
    steps: steps.parsed,
    lineage: lineage.parsed,
    counts: { jobs: jobs.count, steps: steps.count, lineage: lineage.count },
    malformed,
  };
}

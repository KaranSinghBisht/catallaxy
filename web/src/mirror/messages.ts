import { z } from "zod";

/**
 * The engine's topic messages, as `src/engine/messages.ts` and `src/run/commit.ts` write them. The
 * chain port adds a `run` field to every message. Keys are short because a message holds at most
 * 1,024 bytes.
 */

const mode = z.enum(["train", "test"]);

const stepMessage = z.object({
  t: z.literal("step"),
  run: z.string(),
  j: z.string(),
  m: mode,
  s: z.number().int().positive(),
  /** Every eligible mind's bid. */
  b: z.record(z.string(), z.number().int()),
  w: z.string(),
  p: z.string(),
  x: z.number().int(),
  h: z.string(),
  f: z.boolean(),
});

const jobMessage = z.object({
  t: z.literal("job"),
  run: z.string(),
  j: z.string(),
  f: z.string(),
  k: z.string().optional(),
  n: z.string().optional(),
  brief: z.string(),
  /** Commitment to the hidden rule. */
  c: z.string().optional(),
});

const resultMessage = z.object({
  t: z.literal("result"),
  run: z.string(),
  j: z.string(),
  m: mode,
  /** Score in basis points. */
  s: z.number().int().min(0).max(10_000),
  e: z.string(),
  void: z.boolean(),
  tx: z.array(z.string()),
});

const birthMessage = z.object({
  t: z.literal("birth"),
  run: z.string(),
  id: z.string(),
  a: z.string(),
  n: z.number().int().positive(),
  r: z.string(),
  g: z.number().int().min(0),
  by: z.string().nullable(),
  how: z.enum(["seed", "mutate", "amend"]),
  why: z.string(),
  j: z.string().nullable(),
});

const deathMessage = z.object({
  t: z.literal("death"),
  run: z.string(),
  id: z.string(),
  why: z.enum(["job", "rent"]),
  j: z.string(),
});

export const topicMessageSchema = z.discriminatedUnion("t", [stepMessage, jobMessage, resultMessage, birthMessage, deathMessage]);
export type LiveMessage = z.infer<typeof topicMessageSchema>;
export type StepMsg = z.infer<typeof stepMessage>;
export type JobMsg = z.infer<typeof jobMessage>;
export type ResultMsg = z.infer<typeof resultMessage>;
export type BirthMsg = z.infer<typeof birthMessage>;
export type DeathMsg = z.infer<typeof deathMessage>;

export type ParsedMessage =
  | { readonly kind: "mine"; readonly message: LiveMessage }
  | { readonly kind: "other-run" }
  | { readonly kind: "unused" }
  | { readonly kind: "ignored" };

/** Message types the engine writes that the floor does not show: a job's revealed rule, and a run's founding. */
const UNUSED_TYPES = new Set(["rule", "found"]);

/**
 * Sorts a decoded body: a message of this run, a message of another run (the topics are shared),
 * a known message the floor has no use for, or a format this dashboard does not know.
 */
export function parseMessage(body: unknown, run: string): ParsedMessage {
  const owner = z.object({ run: z.string(), t: z.string().optional() }).safeParse(body);
  if (!owner.success || owner.data.run !== run) return { kind: "other-run" };
  const parsed = topicMessageSchema.safeParse(body);
  if (parsed.success) return { kind: "mine", message: parsed.data };
  return owner.data.t !== undefined && UNUSED_TYPES.has(owner.data.t) ? { kind: "unused" } : { kind: "ignored" };
}

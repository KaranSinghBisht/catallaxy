import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { oneLineThought } from "../model/thought";

/**
 * The minds' thoughts at their wake-ups, read from a run's call log (calls.jsonl) for the published job
 * files, as step number → mind → thought. A wake row names the job id the engine played, which is the
 * job file's `record.jobId`: a training job's own id (t12), or a held-out job's id with its label and
 * pass (h01-gen0-r1). The baseline is asked no wake-ups, so its traces get none.
 *
 * The log is only appended to, so one job id can hold several attempts: a training job replayed after a
 * void attempt, or a job cut short by a stop and played again at the restart. The record is the last
 * attempt, so its rows end the job's list. They are found by walking back from the end to the first row
 * that cannot belong to the same attempt (a mind asked twice at one step, or a later step before an
 * earlier one), and are attached only if they agree with the record: at every step with wake-ups, the
 * minds that said yes are the step's awake set, and nobody was asked after the job ended.
 */

/** Step number → mind → thought, as the dashboard reads it. */
export type Thoughts = Record<string, Record<string, string>>;

const wakeRowSchema = z.object({
  kind: z.literal("wake"),
  job: z.string(),
  step: z.number().int().positive(),
  mind: z.string(),
  answer: z.boolean(),
  thought: z.string().optional(),
});
type WakeRow = z.infer<typeof wakeRowSchema>;

const kindSchema = z.looseObject({ kind: z.literal("wake") });

const jobFileSchema = z.looseObject({
  record: z.looseObject({
    jobId: z.string(),
    end: z.string(),
    steps: z.array(z.looseObject({ step: z.number().int().positive(), awake: z.array(z.string()) })),
  }),
});
type JobRecord = z.infer<typeof jobFileSchema>["record"];

export interface CallLog {
  /** Each job id's wake rows, in the order they were written. */
  readonly rows: ReadonlyMap<string, readonly WakeRow[]>;
  /** Lines that are not JSON, and wake rows of another shape. Their thoughts are missing. */
  readonly unreadable: number;
}

/** A line as JSON, or undefined when it is not JSON (for example a line torn by two writers). */
function parseLine(line: string): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    return undefined;
  }
}

/** The wake rows of a run's call log, by job id. A run without a log has none. */
export function readCallLog(path: string): CallLog {
  const rows = new Map<string, WakeRow[]>();
  if (!existsSync(path)) return { rows, unreadable: 0 };
  let unreadable = 0;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line.trim() === "") continue;
    const value = parseLine(line);
    // Actions and births are other kinds of call. A line that is not JSON may have been a wake-up.
    if (value !== undefined && !kindSchema.safeParse(value).success) continue;
    const row = wakeRowSchema.safeParse(value);
    if (!row.success) {
      unreadable += 1;
      continue;
    }
    const list = rows.get(row.data.job);
    if (list === undefined) rows.set(row.data.job, [row.data]);
    else list.push(row.data);
  }
  return { rows, unreadable };
}

/** The rows of a job's last attempt: the end of its list, back to the first row that cannot belong to it. */
function lastAttempt(rows: readonly WakeRow[]): readonly WakeRow[] {
  const asked = new Set<string>();
  let lowest = Number.POSITIVE_INFINITY;
  let start = rows.length;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row === undefined || row.step > lowest || asked.has(`${row.step}:${row.mind}`)) break;
    asked.add(`${row.step}:${row.mind}`);
    lowest = row.step;
    start = index;
  }
  return rows.slice(start);
}

const sameMinds = (said: ReadonlySet<string>, awake: readonly string[]): boolean =>
  said.size === new Set(awake).size && awake.every((mind) => said.has(mind));

/** Whether an attempt's answers are the record's: who said yes at each step with wake-ups, and nobody asked after the end. */
function agrees(rows: readonly WakeRow[], record: JobRecord): boolean {
  const last = record.steps.at(-1)?.step ?? 0;
  // A job that ended with nobody awake asked once more after its last step, and every answer was no.
  const askedUpTo = record.end === "nobody_awake" ? last + 1 : last;
  const yes = new Map<number, Set<string>>();
  for (const row of rows) {
    if (row.step > askedUpTo) return false;
    const said = yes.get(row.step) ?? new Set<string>();
    if (row.answer) said.add(row.mind);
    yes.set(row.step, said);
  }
  // A step with no rows is a closing step, where nobody is asked.
  const awake = new Map(record.steps.map((step) => [step.step, step.awake]));
  return [...yes].every(([step, said]) => sameMinds(said, awake.get(step) ?? []));
}

const byKey = <T>([a]: [string, T], [b]: [string, T]): number => (a < b ? -1 : a > b ? 1 : 0);

/** The thoughts in `rows`, steps in order and minds sorted; null when none has one. */
function collect(rows: readonly WakeRow[]): Thoughts | null {
  const steps = new Map<number, Map<string, string>>();
  for (const row of rows) {
    const thought = oneLineThought(row.thought);
    if (thought === null) continue;
    const minds = steps.get(row.step) ?? new Map<string, string>();
    minds.set(row.mind, thought);
    steps.set(row.step, minds);
  }
  if (steps.size === 0) return null;
  const ordered = [...steps].sort(([a], [b]) => a - b);
  return Object.fromEntries(ordered.map(([step, minds]) => [String(step), Object.fromEntries([...minds].sort(byKey))]));
}

export interface WithThoughts {
  /** The file's data, with `thoughts` added after its other fields when there are any. */
  readonly data: unknown;
  readonly attached: boolean;
  /** The log holds thoughts for this job that do not agree with its record, so none were added. */
  readonly disagrees: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A job file's data with its thoughts from `log`. Data that is not a job file, or has no thoughts, comes back as it was. */
export function withThoughts(data: unknown, log: CallLog): WithThoughts {
  const unchanged: WithThoughts = { data, attached: false, disagrees: false };
  const file = jobFileSchema.safeParse(data);
  if (!file.success || !isObject(data)) return unchanged;
  const attempt = lastAttempt(log.rows.get(file.data.record.jobId) ?? []);
  const thoughts = collect(attempt);
  if (thoughts === null) return unchanged;
  if (!agrees(attempt, file.data.record)) return { ...unchanged, disagrees: true };
  // The original object, not the parsed one, so that every field keeps its place.
  return { data: { ...data, thoughts }, attached: true, disagrees: false };
}

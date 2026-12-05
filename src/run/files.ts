import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { EconomyState, JobRecord } from "../engine/economy";
import type { Mind } from "../engine/types";

/**
 * A run's files under runs/<name>/: the state to restart from, one record per job, every mind's
 * prompt, and the model's answers. They are the full traces behind the hashes on the topics.
 */

const mindSchema = z.object({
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
const stateSchema = z.object({
  minds: z.array(mindSchema),
  dead: z.array(mindSchema),
  ledger: z.record(z.string(), z.number().int()),
  jobsRun: z.number().int().min(0),
  nextSerial: z.number().int().positive(),
  initialRoles: z.array(z.string()),
});

const UNFINISHED = "unfinished.json";
const unfinishedSchema = z.object({ job: z.string(), jobsRun: z.number().int().min(0), at: z.string() });

export class RunFiles {
  constructor(readonly dir: string) {}

  private write(path: string, value: unknown): void {
    const full = join(this.dir, path);
    mkdirSync(dirname(full), { recursive: true });
    // Written beside the file and renamed over it, so another process reading it (held-out passes run
    // side by side) never sees half a file.
    const temporary = `${full}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
    renameSync(temporary, full);
  }

  loadState(): EconomyState | null {
    const path = join(this.dir, "state.json");
    if (!existsSync(path)) return null;
    const parsed = stateSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!parsed.success) throw new Error(`${path} is not a readable run state`);
    return parsed.data;
  }

  saveState(state: EconomyState): void {
    this.write("state.json", state);
    for (const mind of [...state.minds, ...state.dead]) this.saveMind(mind, state.minds.includes(mind));
  }

  /**
   * During a job, after the chain has moved: saves a state that matches the chain and notes the
   * job as unfinished. `finishJob` removes the note. A note still there at the next start means
   * the job was cut short: it counts as played, but its record and some births are missing.
   */
  saveCheckpoint(state: EconomyState, jobId: string): void {
    this.saveState(state);
    this.write(UNFINISHED, { job: jobId, jobsRun: state.jobsRun, at: new Date().toISOString() });
  }

  finishJob(): void {
    rmSync(join(this.dir, UNFINISHED), { force: true });
  }

  /** The job an earlier start left unfinished, or null. The note is kept as `cut-short-<job>.json`. */
  takeUnfinished(): string | null {
    const path = join(this.dir, UNFINISHED);
    if (!existsSync(path)) return null;
    const note = unfinishedSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!note.success) throw new Error(`${path} is not readable`);
    renameSync(path, join(this.dir, `cut-short-${note.data.job}.json`));
    return note.data.job;
  }

  /** A mind's public card, with its whole strategy. */
  private saveMind(mind: Mind, alive: boolean): void {
    this.write(join("minds", `${mind.id}.json`), { ...mind, alive });
  }

  /** `folder` separates training records from each held-out pass. */
  saveJob(folder: string, name: string, value: { record: JobRecord } & Record<string, unknown>): void {
    this.write(join(folder, `${name}.json`), value);
  }

  saveSummary(name: string, value: unknown): void {
    this.write(`${name}.json`, value);
  }

  /** A summary `saveSummary` wrote, parsed but not checked; null when there is none. */
  loadSummary(name: string): unknown {
    const path = join(this.dir, `${name}.json`);
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as unknown) : null;
  }

  appendCall(entry: unknown): void {
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, "calls.jsonl"), `${JSON.stringify(entry)}\n`);
  }
}

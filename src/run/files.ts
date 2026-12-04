import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

export class RunFiles {
  constructor(readonly dir: string) {}

  private write(path: string, value: unknown): void {
    const full = join(this.dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, `${JSON.stringify(value, null, 2)}\n`);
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

  appendCall(entry: unknown): void {
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, "calls.jsonl"), `${JSON.stringify(entry)}\n`);
  }
}

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EconomyState } from "../engine/economy";
import { sha256Hex } from "../engine/rng";
import { HOUSE, type Ledger } from "../engine/types";
import { canonical } from "../run/commit";
import { RunFiles } from "../run/files";
import type { Findings, JobBook } from "./findings";
import type { JobRow } from "./job";
import type { Replay } from "./replay";

/**
 * `--against runs/<name>`: the engine's private files, checked against the public replay. The
 * replay never needs them; this shows that the full traces behind the public hashes agree with it.
 */

const legs = z.array(z.array(z.object({ account: z.string(), amount: z.number().int() })));

const recordFileSchema = z.object({
  record: z.object({
    jobId: z.string(),
    steps: z.array(z.object({ actionHash: z.string() })),
    evidence: z.array(z.object({ input: z.unknown(), output: z.string() })),
    verdict: z.object({ scoreBp: z.number().int() }),
    void: z.boolean(),
    settlement: legs,
    rent: legs,
    transactions: z.array(z.string()),
    wealth: z.record(z.string(), z.number().int()),
  }),
});

export type PrivateRecord = z.infer<typeof recordFileSchema>["record"];

export interface RunFolder {
  readonly records: ReadonlyMap<string, PrivateRecord>;
  readonly state: EconomyState | null;
  readonly unreadable: readonly string[];
}

/** A file's JSON, or `undefined` if it is not JSON. */
function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** Every job record under the folder (train/, heldout-*), and the state file. */
export function readRunFolder(dir: string): RunFolder {
  if (!existsSync(dir)) throw new Error(`${dir} does not exist`);
  const records = new Map<string, PrivateRecord>();
  const unreadable: string[] = [];
  const folders = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== "minds");
  for (const folder of folders) {
    for (const name of readdirSync(join(dir, folder.name)).filter((file) => file.endsWith(".json"))) {
      const path = join(dir, folder.name, name);
      const parsed = recordFileSchema.safeParse(readJson(path));
      if (parsed.success) records.set(parsed.data.record.jobId, parsed.data.record);
      else unreadable.push(path);
    }
  }
  return { records, state: new RunFiles(dir).loadState(), unreadable };
}

/** The engine's action hash (src/engine/job.ts) of each piece of evidence. */
const evidenceHash = (item: PrivateRecord["evidence"][number]): string => sha256Hex(JSON.stringify({ input: item.input ?? null, output: item.output }));

function compareLedgers(what: string, ours: Ledger, theirs: Readonly<Record<string, number>>, withHouse: boolean, book: JobBook): void {
  const accounts = new Set([...Object.keys(ours), ...Object.keys(theirs)].filter((account) => withHouse || account !== HOUSE));
  const differ = [...accounts].filter((account) => ours[account] !== theirs[account]);
  if (differ.length > 0) book.mismatch(`${what} differs from the replay for ${differ.join(", ")}`);
}

function checkRecord(row: JobRow, record: PrivateRecord, withHouse: boolean, book: JobBook): void {
  if (record.verdict.scoreBp !== row.scoreBp) book.mismatch(`the private record's score is ${record.verdict.scoreBp}; the published score is ${row.scoreBp}`);
  if (record.void !== row.void) book.mismatch(`the private record says void ${record.void}; the replay says ${row.void}`);
  const hashes = record.steps.map((step) => step.actionHash);
  if (canonical(hashes) !== canonical(row.hashes)) book.mismatch("the private record's action hashes differ from the step messages'");
  const traced = record.evidence.map(evidenceHash);
  if (canonical(traced) !== canonical(hashes)) book.mismatch("the private evidence does not hash to the record's action hashes");
  if (canonical(record.settlement) !== canonical(row.settlement)) book.mismatch("the private record's settlement differs from the replay's");
  if (canonical(record.rent) !== canonical(row.rent)) book.mismatch("the private record's rent differs from the replay's");
  if (canonical(record.transactions) !== canonical(row.tx)) book.mismatch("the private record's transactions differ from the result message's");
  compareLedgers("the private record's wealth", row.ledger, record.wealth, withHouse, book);
}

/** Adds what disagrees to the replay's findings; returns how many jobs had a private record. */
export function crossCheck(replay: Replay, folder: RunFolder, findings: Findings = replay.findings): number {
  for (const path of folder.unreadable) findings.note(null, `--against: ${path} is not a job record`);
  const withHouse = replay.houseFloat !== null;
  let checked = 0;
  for (const row of replay.rows) {
    const record = folder.records.get(row.jobId);
    if (record === undefined) {
      findings.note(row.jobId, "--against: no private record for this job");
      continue;
    }
    checkRecord(row, record, withHouse, findings.of(row.jobId));
    checked += 1;
  }
  if (folder.state === null) findings.note(null, "--against: no state file");
  else if (replay.stoppedAt === null && replay.open.length === 0) {
    const book = findings.of("state.json");
    if (folder.state.jobsRun !== replay.state.jobsRun) book.mismatch(`the state file has played ${folder.state.jobsRun} training jobs; the replay ${replay.state.jobsRun}`);
    compareLedgers("the state file's ledger", replay.state.ledger, folder.state.ledger, withHouse, book);
  }
  return checked;
}

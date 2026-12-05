import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { readPublishedIdentity } from "../identity/state";
import { readRunEns } from "../registry/ens/run-note";
import { readReplaySummary, replaySummarySchema } from "../replay/summary";
import { readCallLog, withThoughts, type CallLog } from "./thoughts";

/**
 * Copies a run's trace files from runs/<run>/ into web/public/data/<run>/ for the dashboard, and
 * keeps web/public/data/index.json current.
 *
 *   npm run publish:traces -- --run sample-1
 *
 * Only the files the dashboard reads are copied. The model-call log (calls.jsonl) and restart
 * notes stay behind. A manifest lists what was copied, because a static site cannot list a folder.
 * The minds' thoughts at their wake-ups are taken from the log into the job files they belong to
 * (`thoughts.ts`); a run whose log holds none publishes its job files byte for byte.
 * The run's bid rule is taken from runs/<run>/replay.json, which `npm run replay -- --summary` writes
 * from the run's founding message; a run with no such file is published without one.
 */

const RUN_NAME = /^[a-z0-9-]{1,30}$/;

/** Relative paths (with "/") that are published, in the shapes `RunFiles` writes. */
const PUBLISHED: readonly RegExp[] = [
  /^baseline(?:-scripted)?(?:\.json|-r\d+\/[A-Za-z0-9._-]+\.json)$/,
  /^state\.json$/,
  /^registry\.json$/,
  /^summary-after-\d+\.json$/,
  /^adjustment-after-\d+\.json$/,
  /^cut-short-[A-Za-z0-9-]+\.json$/,
  /^heldout-[a-z0-9]{1,8}\.json$/,
  /^minds\/[A-Za-z0-9-]+\.json$/,
  /^train\/[A-Za-z0-9._-]+\.json$/,
  /^heldout-[a-z0-9]{1,8}-r\d+\/[A-Za-z0-9._-]+\.json$/,
];

export function isPublished(path: string): boolean {
  return PUBLISHED.some((pattern) => pattern.test(path));
}

/** Every file under `dir`, as sorted relative paths with "/" separators. */
export function listFiles(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listFiles(dir, path));
    else if (entry.isFile()) found.push(path);
  }
  return found.sort();
}

const networkSchema = z.enum(["testnet", "mainnet"]);
const summarySchema = z.object({ network: networkSchema, model: z.string().min(1) });
const stateSchema = z.object({ minds: z.array(z.unknown()), dead: z.array(z.unknown()), jobsRun: z.number().int().min(0) });

const entrySchema = z.object({
  name: z.string().regex(RUN_NAME),
  network: networkSchema,
  /** From the newest summary; `null` while the run has none. */
  model: z.string().nullable(),
  jobsRun: z.number().int().min(0),
  minds: z.number().int().min(0),
  dead: z.number().int().min(0),
  heldout: z.array(z.string()),
  /** The ENS name the run's minds are named under (run-2.catallaxy.eth), for a run that has names. */
  ens: z.string().optional(),
  /** The bid rule in the run's founding message, for a run whose replay has been summarised. */
  bidScheme: replaySummarySchema.shape.bidScheme.optional(),
});
export type IndexEntry = z.infer<typeof entrySchema>;

const indexSchema = z.object({ format: z.literal(1), runs: z.array(entrySchema) });

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error instanceof Error ? error.message : "unreadable"}`);
  }
}

/** The newest summary-after-NNN.json among `files`, or null. */
function newestSummary(dir: string, files: readonly string[]): z.infer<typeof summarySchema> | null {
  const names = files.filter((file) => /^summary-after-\d+\.json$/.test(file)).sort();
  const last = names.at(-1);
  if (last === undefined) return null;
  const parsed = summarySchema.safeParse(readJson(join(dir, last)));
  if (!parsed.success) throw new Error(`${join(dir, last)} has no network and model`);
  return parsed.data;
}

export function buildEntry(name: string, dir: string, files: readonly string[], network: IndexEntry["network"], model: string | null, ens: string | null = null, bidScheme: IndexEntry["bidScheme"] = undefined): IndexEntry {
  const path = join(dir, "state.json");
  const state = stateSchema.safeParse(readJson(path));
  if (!state.success) throw new Error(`${path} is not a readable state`);
  const heldout = files.flatMap((file) => /^heldout-([a-z0-9]{1,8})\.json$/.exec(file)?.[1] ?? []);
  return {
    name,
    network,
    model,
    jobsRun: state.data.jobsRun,
    minds: state.data.minds.length,
    dead: state.data.dead.length,
    heldout,
    ...(ens === null ? {} : { ens }),
    ...(bidScheme === undefined ? {} : { bidScheme }),
  };
}

/** The bid rule the run's own founding message carries, as its replay summary recorded it; undefined when there is none. */
function bidSchemeOf(source: string, run: string): IndexEntry["bidScheme"] {
  const path = join(source, "replay.json");
  const summary = readReplaySummary(path);
  if (summary === null) return undefined;
  if (summary.run !== run) throw new Error(`${path} is the replay of run ${summary.run}, not of ${run}`);
  return summary.configFrom === "founding message" ? summary.bidScheme : undefined;
}

export function readIndex(path: string): IndexEntry[] {
  if (!existsSync(path)) return [];
  const parsed = indexSchema.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`${path} is not a readable index; remove it to start again`);
  return parsed.data.runs;
}

export function writeIndex(path: string, runs: readonly IndexEntry[]): void {
  const sorted = [...runs].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ format: 1, runs: sorted }, null, 2)}\n`);
}

export interface PublishOptions {
  readonly run: string;
  /** The folder holding the runs (default `runs`). */
  readonly from: string;
  /** The dashboard's data folder (default `web/public/data`). */
  readonly out: string;
  readonly deployments: string;
  /** Used when the run has no summary yet. */
  readonly network: IndexEntry["network"];
  /**
   * The job folders the run was played on, when they are not the defaults (jobs/train and
   * jobs/heldout). The dashboard puts them in the replay command it shows.
   */
  readonly jobs?: readonly string[];
}

/** A folder under jobs/, written the way the replay command takes it. */
export const JOB_DIR = /^jobs(?:\/[a-z0-9][a-z0-9_-]*)+$/;

function jobFolders(dirs: readonly string[] | undefined): { jobs?: readonly string[] } {
  if (dirs === undefined || dirs.length === 0) return {};
  const bad = dirs.find((dir) => !JOB_DIR.test(dir));
  if (bad !== undefined) throw new Error(`--jobs ${bad} is not a folder under jobs/ (for example jobs/sample-3/train)`);
  return { jobs: dirs };
}

/** Job files given their minds' thoughts, those left without because the log disagreed with them, and unreadable log lines. */
export interface ThoughtReport {
  readonly attached: number;
  readonly disagreeing: readonly string[];
  readonly unreadable: number;
}

export interface Published {
  readonly entry: IndexEntry;
  readonly copied: number;
  readonly skipped: readonly string[];
  readonly deployment: boolean;
  readonly thoughts: ThoughtReport;
}

/** Map each public path to its source, taking traces only from the selected baseline. */
function publicFiles(all: readonly string[]): Map<string, string> {
  const files = new Map<string, string>();
  const baseline = all.includes("baseline.json") ? "baseline" : all.includes("baseline-scripted.json") ? "baseline-scripted" : null;
  for (const file of all.filter(isPublished)) {
    if (file.startsWith("baseline")) {
      if (baseline !== null && (file === `${baseline}.json` || file.startsWith(`${baseline}-r`))) {
        files.set(`heldout-baseline${file.slice(baseline.length)}`, file);
      }
    } else if (baseline === null || !/^heldout-baseline(?:\.|-r)/.test(file)) {
      files.set(file, file);
    }
  }
  return files;
}

/** A held-out job's trace, as the economy saves it (`record.verdict`) or the baseline does (`verdict`). */
const HELDOUT_TRACE = /^heldout-[a-z0-9]{1,8}-r\d+\//;
/** Notes that state a hidden rule's answer: family A's broken conditions, E's number, D's red flags. */
const ANSWER_NOTE = /^(?:broken conditions|right answer|red flags):/;
const notesSchema = z.looseObject({ notes: z.array(z.string()) });
const traceSchema = z.looseObject({ verdict: notesSchema.optional(), record: z.looseObject({ verdict: notesSchema.optional() }).optional() });

/**
 * Some of the checker's notes state the hidden rule's answer (the conditions a token breaks, the number a
 * depth question asks for, the red flags a review should find). A held-out job is played again later, so
 * its published trace keeps the score lines and drops those.
 */
export function withoutAnswers(data: unknown): unknown {
  const trace = traceSchema.safeParse(data);
  if (!trace.success) return data;
  const strip = (verdict: z.infer<typeof notesSchema>) => ({ ...verdict, notes: verdict.notes.filter((note) => !ANSWER_NOTE.test(note)) });
  const { verdict, record } = trace.data;
  return {
    ...trace.data,
    ...(verdict === undefined ? {} : { verdict: strip(verdict) }),
    ...(record === undefined ? {} : { record: { ...record, ...(record.verdict === undefined ? {} : { verdict: strip(record.verdict) }) } }),
  };
}

/** A training record or a held-out pass's trace: the files the minds' thoughts belong to. */
const isJobTrace = (file: string): boolean => file.startsWith("train/") || HELDOUT_TRACE.test(file);

function copyAll(source: string, target: string, files: ReadonlyMap<string, string>, log: CallLog): ThoughtReport {
  let attached = 0;
  const disagreeing: string[] = [];
  for (const [file, original] of files) {
    mkdirSync(dirname(join(target, file)), { recursive: true });
    const path = join(target, file);
    copyFileSync(join(source, original), path);
    const data = readJson(path);
    const heldout = HELDOUT_TRACE.test(file);
    const shown = heldout ? withoutAnswers(data) : data;
    // Thoughts are added after the answers are stripped; a file without thoughts is left as it was.
    const traced = isJobTrace(file) ? withThoughts(shown, log) : { data: shown, attached: false, disagrees: false };
    if (traced.attached) attached += 1;
    if (traced.disagrees) disagreeing.push(file);
    if (heldout || traced.attached) writeFileSync(path, `${JSON.stringify(traced.data, null, 2)}\n`);
    if (original === "baseline-scripted.json" && !z.object({ model: z.literal("scripted") }).safeParse(data).success) {
      throw new Error(`${original} must identify its model as scripted`);
    }
  }
  return { attached, disagreeing, unreadable: log.unreadable };
}

const entity = z.string().regex(/^\d+\.\d+\.\d+$/);
const deploymentSchema = z.object({
  network: networkSchema,
  house: entity.optional(),
  desk: entity.optional(),
  topics: z.object({ jobs: entity.optional(), steps: entity.optional(), lineage: entity.optional() }).default({}),
});

/** Copies a deployment file next to the run so the dashboard knows the topics. Returns whether there was one. */
function copyDeployment(options: PublishOptions, network: string, target: string): boolean {
  const path = join(options.deployments, `${network}.json`);
  if (!existsSync(path)) return false;
  const parsed = deploymentSchema.safeParse(readJson(path));
  if (!parsed.success || parsed.data.network !== network) throw new Error(`${path} is not a readable ${network} deployment`);
  // A run played with --ens also says where its minds are named, so the dashboard can resolve them,
  // and a run whose minds were registered by `npm run identity` names their ERC-8004 entries.
  const ens = readRunEns(join(options.from, options.run));
  const identity = readPublishedIdentity(join(options.from, options.run));
  const published = { ...parsed.data, ...(ens === null ? {} : { ens }), ...(identity === null ? {} : { identity }) };
  writeFileSync(join(target, "deployment.json"), `${JSON.stringify(published, null, 2)}\n`);
  return true;
}

/** Install the staged run and index together, restoring the previous folder if either rename fails. */
function installRun(options: PublishOptions, stage: string): void {
  const target = join(options.out, options.run);
  const next = join(stage, "run");
  const previous = join(stage, "previous");
  const replacing = existsSync(target);
  if (replacing) renameSync(target, previous);
  try {
    renameSync(next, target);
    renameSync(join(stage, "index.json"), join(options.out, "index.json"));
  } catch (error) {
    if (!existsSync(next)) renameSync(target, next);
    if (replacing) renameSync(previous, target);
    throw error;
  }
}

export function publishRun(options: PublishOptions): Published {
  if (!RUN_NAME.test(options.run)) throw new Error("--run is lowercase letters, digits and hyphens");
  const source = join(options.from, options.run);
  if (!existsSync(source)) throw new Error(`${source} does not exist`);
  const all = listFiles(source);
  const sources = publicFiles(all);
  const files = [...sources.keys()].sort();
  if (!files.includes("state.json")) throw new Error(`${source} has no state.json: nothing to publish yet`);
  const log = readCallLog(join(source, "calls.jsonl"));
  mkdirSync(options.out, { recursive: true });
  // A single staging directory also keeps two publishers from overwriting the same index.
  const stage = join(options.out, ".publishing");
  if (existsSync(stage)) throw new Error(`${stage} exists: another publish is running, or one was cut short. Look inside before deleting it`);
  mkdirSync(stage);
  let installed = false;
  try {
    const next = join(stage, "run");
    mkdirSync(next);
    const thoughts = copyAll(source, next, sources, log);
    const summary = newestSummary(next, files);
    const network = summary?.network ?? options.network;
    const deployment = copyDeployment(options, network, next);
    const listed = deployment ? [...files, "deployment.json"].sort() : files;
    const bidScheme = bidSchemeOf(source, options.run);
    const manifest = { format: 1, run: options.run, network, files: listed, ...jobFolders(options.jobs), ...(bidScheme === undefined ? {} : { bidScheme }) };
    writeFileSync(join(next, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    const entry = buildEntry(options.run, next, files, network, summary?.model ?? null, readRunEns(join(options.from, options.run))?.parent ?? null, bidScheme);
    const others = readIndex(join(options.out, "index.json")).filter((other) => other.name !== options.run);
    writeIndex(join(stage, "index.json"), [...others, entry]);
    installRun(options, stage);
    installed = true;
    const copied = new Set(sources.values());
    return { entry, copied: files.length, skipped: all.filter((file) => !copied.has(file)), deployment, thoughts };
  } finally {
    // Keep the backup available if restoring it failed.
    if (installed || !existsSync(join(stage, "previous"))) rmSync(stage, { recursive: true });
  }
}

function main(): void {
  const { values } = parseArgs({
    options: {
      run: { type: "string" },
      from: { type: "string", default: "runs" },
      out: { type: "string", default: "web/public/data" },
      deployments: { type: "string", default: "deployments" },
      network: { type: "string", default: "testnet" },
      jobs: { type: "string", multiple: true },
    },
  });
  if (values.run === undefined) throw new Error("--run is required: the folder name under runs/");
  const network = networkSchema.safeParse(values.network);
  if (!network.success) throw new Error("--network is testnet or mainnet");
  const missing = (values.jobs ?? []).find((dir) => statSync(dir, { throwIfNoEntry: false })?.isDirectory() !== true);
  if (missing !== undefined) throw new Error(`--jobs ${missing} is not a folder`);
  const jobs = values.jobs === undefined ? {} : { jobs: values.jobs };
  const result = publishRun({ run: values.run, from: values.from, out: values.out, deployments: values.deployments, network: network.data, ...jobs });
  const say = (line: string): void => void process.stdout.write(`${line}\n`);
  say(`Published run ${values.run} (${result.entry.network}, model ${result.entry.model ?? "not recorded yet"}): ${result.copied} files to ${join(values.out, values.run)}.`);
  say(result.entry.bidScheme === undefined ? "No replay summary (runs/<run>/replay.json): the dashboard will not name the run's bid rule." : `Bid rule, from the replay of the founding message: ${result.entry.bidScheme}.`);
  say(result.deployment ? "Included the deployment file." : `No deployments/${result.entry.network}.json found; live mode will be unavailable.`);
  if (result.skipped.length > 0) say(`Left out: ${result.skipped.join(", ")}`);
  const { attached, disagreeing, unreadable } = result.thoughts;
  if (attached > 0) say(`Added the minds' thoughts to ${attached} job files.`);
  if (disagreeing.length > 0) say(`Left the thoughts out of ${disagreeing.length} job files whose wake-ups in calls.jsonl do not match their record: ${disagreeing.join(", ")}`);
  if (unreadable > 0) say(`calls.jsonl has ${unreadable} unreadable lines; any thoughts on them are missing.`);
  say(`Index: ${join(values.out, "index.json")}`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`publish failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  }
}

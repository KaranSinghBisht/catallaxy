import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";

/**
 * Copies a run's trace files from runs/<run>/ into web/public/data/<run>/ for the dashboard, and
 * keeps web/public/data/index.json current.
 *
 *   npm run publish:traces -- --run sample-1
 *
 * Only the files the dashboard reads are copied. The model-call log (calls.jsonl) and restart
 * notes stay behind. A manifest lists what was copied, because a static site cannot list a folder.
 */

const RUN_NAME = /^[a-z0-9-]{1,30}$/;

/** Relative paths (with "/") that are published, in the shapes `RunFiles` writes. */
const PUBLISHED: readonly RegExp[] = [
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

export function buildEntry(name: string, dir: string, files: readonly string[], network: IndexEntry["network"], model: string | null): IndexEntry {
  const state = stateSchema.safeParse(files.includes("state.json") ? readJson(join(dir, "state.json")) : null);
  const heldout = files.flatMap((file) => /^heldout-([a-z0-9]{1,8})\.json$/.exec(file)?.[1] ?? []);
  return {
    name,
    network,
    model,
    jobsRun: state.success ? state.data.jobsRun : 0,
    minds: state.success ? state.data.minds.length : 0,
    dead: state.success ? state.data.dead.length : 0,
    heldout,
  };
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
}

export interface Published {
  readonly entry: IndexEntry;
  readonly copied: number;
  readonly skipped: readonly string[];
  readonly deployment: boolean;
}

function copyAll(source: string, target: string, files: readonly string[]): void {
  for (const file of files) {
    readJson(join(source, file));
    mkdirSync(dirname(join(target, file)), { recursive: true });
    copyFileSync(join(source, file), join(target, file));
  }
}

/** Copies a deployment file next to the run so the dashboard knows the topics. Returns whether there was one. */
function copyDeployment(options: PublishOptions, network: string, target: string): boolean {
  const path = join(options.deployments, `${network}.json`);
  if (!existsSync(path)) return false;
  readJson(path);
  copyFileSync(path, join(target, "deployment.json"));
  return true;
}

export function publishRun(options: PublishOptions): Published {
  if (!RUN_NAME.test(options.run)) throw new Error("--run is lowercase letters, digits and hyphens");
  const source = join(options.from, options.run);
  if (!existsSync(source)) throw new Error(`${source} does not exist`);
  const all = listFiles(source);
  const files = all.filter(isPublished);
  if (!files.includes("state.json")) throw new Error(`${source} has no state.json: nothing to publish yet`);
  const summary = newestSummary(source, files);
  const network = summary?.network ?? options.network;

  const target = join(options.out, options.run);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  copyAll(source, target, files);
  const deployment = copyDeployment(options, network, target);
  const listed = deployment ? [...files, "deployment.json"].sort() : files;
  writeFileSync(join(target, "manifest.json"), `${JSON.stringify({ format: 1, run: options.run, network, files: listed }, null, 2)}\n`);

  const entry = buildEntry(options.run, source, files, network, summary?.model ?? null);
  const indexPath = join(options.out, "index.json");
  writeIndex(indexPath, [...readIndex(indexPath).filter((other) => other.name !== options.run), entry]);
  return { entry, copied: files.length, skipped: all.filter((file) => !isPublished(file)), deployment };
}

function main(): void {
  const { values } = parseArgs({
    options: {
      run: { type: "string" },
      from: { type: "string", default: "runs" },
      out: { type: "string", default: "web/public/data" },
      deployments: { type: "string", default: "deployments" },
      network: { type: "string", default: "testnet" },
    },
  });
  if (values.run === undefined) throw new Error("--run is required: the folder name under runs/");
  const network = networkSchema.safeParse(values.network);
  if (!network.success) throw new Error("--network is testnet or mainnet");
  const result = publishRun({ run: values.run, from: values.from, out: values.out, deployments: values.deployments, network: network.data });
  const say = (line: string): void => void process.stdout.write(`${line}\n`);
  say(`Published run ${values.run} (${result.entry.network}, model ${result.entry.model ?? "not recorded yet"}): ${result.copied} files to ${join(values.out, values.run)}.`);
  say(result.deployment ? "Included the deployment file." : `No deployments/${result.entry.network}.json found; live mode will be unavailable.`);
  if (result.skipped.length > 0) say(`Left out: ${result.skipped.join(", ")}`);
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

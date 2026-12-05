import type { z } from "zod";
import { DataError, fetchJson, type Fetcher } from "./fetchJson";
import {
  deploymentSchema,
  heldoutSummarySchema,
  indexSchema,
  jobFileSchema,
  manifestSchema,
  RUN_NAME,
  registrySchema,
  stateSchema,
  summarySchema,
  type Deployment,
  type EconomyState,
  type HeldoutSummary,
  type BidScheme,
  type IndexEntry,
  type JobFile,
  type Network,
  type RegistryRecord,
  type Summary,
} from "./schemas";

/** Loads a published run: its manifest, then every file the manifest lists. */

export interface RunData {
  readonly name: string;
  readonly network: Network;
  readonly deployment: Deployment | null;
  readonly state: EconomyState;
  /** Empty for a run published before registry files existed. */
  readonly registry: readonly RegistryRecord[];
  /** Training jobs in order. */
  readonly jobs: readonly JobFile[];
  /** The newest summary, or null while the run has none. */
  readonly summary: Summary | null;
  readonly heldout: readonly HeldoutSummary[];
  /** Files that could not be read or did not match their shape; the rest of the run still shows. */
  readonly problems: readonly string[];
  /** The job folders the run was played on; empty means the defaults, jobs/train and jobs/heldout. */
  readonly jobDirs: readonly string[];
  /** The bid rule in the run's founding message; null for a run published without a replay summary. */
  readonly bidScheme: BidScheme | null;
}

export interface LoadOptions {
  readonly base: string;
  readonly fetcher?: Fetcher;
}

export function dataBase(): string {
  return `${import.meta.env.BASE_URL}data`;
}

export function loadIndex(options: LoadOptions): Promise<readonly IndexEntry[]> {
  return fetchJson(`${options.base}/index.json`, indexSchema, options.fetcher).then((index) => index.runs);
}

const numberOf = (path: string): number => Number(/(\d+)\.json$/.exec(path)?.[1] ?? 0);

/** Reads each file; a failure is reported as a problem and yields nothing. */
async function readAll<T>(base: string, paths: readonly string[], parse: (path: string) => Promise<T>, problems: string[]): Promise<T[]> {
  const settled = await Promise.allSettled(paths.map(parse));
  const out: T[] = [];
  for (const [index, result] of settled.entries()) {
    if (result.status === "fulfilled") out.push(result.value);
    else problems.push(result.reason instanceof Error ? result.reason.message : `${base}/${paths[index] ?? ""} failed`);
  }
  return out;
}

export async function loadRun(name: string, options: LoadOptions): Promise<RunData> {
  if (!RUN_NAME.test(name)) throw new DataError(`"${name}" is not a run name`);
  const root = `${options.base}/${name}`;
  const { fetcher } = options;
  const get = <T>(path: string, schema: z.ZodType<T>): Promise<T> => fetchJson(`${root}/${path}`, schema, fetcher);

  const manifest = await get("manifest.json", manifestSchema);
  const has = (path: string): boolean => manifest.files.includes(path);
  const problems: string[] = [];
  const pick = (pattern: RegExp): string[] => manifest.files.filter((file) => pattern.test(file));

  const [state, deployment, registry, jobs, summaries, heldout] = await Promise.all([
    get("state.json", stateSchema),
    has("deployment.json") ? readAll(root, ["deployment.json"], (p) => get(p, deploymentSchema), problems) : Promise.resolve([]),
    has("registry.json") ? readAll(root, ["registry.json"], (p) => get(p, registrySchema), problems) : Promise.resolve([]),
    readAll(root, pick(/^train\/[^/]+\.json$/), (p) => get(p, jobFileSchema), problems),
    readAll(root, pick(/^summary-after-\d+\.json$/).sort((a, b) => numberOf(a) - numberOf(b)), (p) => get(p, summarySchema), problems),
    readAll(root, pick(/^heldout-[a-z0-9]+\.json$/), (p) => get(p, heldoutSummarySchema), problems),
  ]);

  return {
    name,
    network: manifest.network,
    deployment: deployment[0] ?? null,
    state,
    registry: registry[0] ?? [],
    jobs: jobs.sort((a, b) => a.record.number - b.record.number),
    summary: summaries.at(-1) ?? null,
    heldout,
    problems,
    jobDirs: manifest.jobs ?? [],
    bidScheme: manifest.bidScheme ?? null,
  };
}

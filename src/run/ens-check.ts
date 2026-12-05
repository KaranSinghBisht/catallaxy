import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createPublicClient } from "viem";
import { sepoliaTransport } from "../registry/ens/transport";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { readDeployment } from "../chain/deployment";
import type { MindRecord } from "../engine/ports";
import type { EnsClient } from "../registry/ens/client";
import { readEnsDeployment, type EnsDeployment } from "../registry/ens/deployment";
import type { OwnerOf } from "../registry/ens/registry";
import type { Repair } from "../registry/lineage";
import type { RecordLayout } from "../registry/ens/records";
import { readPopulation, type Population } from "../registry/ens/restore";
import { ViemEnsClient } from "../registry/ens/viem-client";
import { readRegistryFile } from "../registry/mind-record";
import { ensureRunEns, runLayout, writerClients } from "./ens";
import { ensEnvSchema, ensReadEnvSchema, loadEnv, mindSeedEnvSchema, type EnsReadEnv } from "./env";
import { mindOwners } from "./ens-owners";
import { repairEns, topicCheck } from "./ens-topic";
import { say } from "./report";
import { describeError } from "../registry/errors";

const columns = ["id", "role", "status", "account"] as const;
const otherFields = ["serial", "bid", "generation", "parent", "method", "genomeHash"] as const;

function cell(file?: string, ens?: string): string {
  if (file === undefined) return `${ens} (missing from file)`;
  if (ens === undefined) return `${file} (missing from ENS)`;
  return file === ens ? `${file} (agrees)` : `file=${file}, ENS=${ens} (differs)`;
}

export function comparePopulation(file: readonly MindRecord[], population: Population) {
  const local = new Map(file.map((mind) => [mind.id, mind]));
  const remote = new Map(population.records.map((mind) => [mind.id, mind]));
  const ids = new Set([...local.keys(), ...remote.keys()]);
  const lines = ["ID\tRole\tStatus\tHedera account"];
  let differing = 0;
  for (const id of ids) {
    const a = local.get(id);
    const b = remote.get(id);
    const cells = columns.map((key) => cell(a?.[key], b?.[key]));
    const other = a && b ? otherFields.filter((key) => a[key] !== b[key]) : [];
    if (other.length > 0) cells.push(`different fields: ${other.join(", ")}`);
    if (!a || !b || other.length > 0 || columns.some((key) => a[key] !== b[key])) differing++;
    lines.push(cells.join("\t"));
  }
  for (const { name, reason } of population.skipped) lines.push(`Skipped ${name}: ${reason}`);
  const agrees = differing === 0 && population.skipped.length === 0;
  lines.push(`ENS check ${agrees ? "passed" : "failed"}: ${ids.size} minds, ${differing} differing or missing, ${population.skipped.length} skipped.`);
  return { agrees, lines };
}

/** What `--repair --send` writes with: Sepolia transactions from ENS_WRITER_KEY. Tests pass a stand-in. */
export interface EnsWriter {
  setup(parent: string): Promise<EnsDeployment>;
  client(deployment: EnsDeployment): Promise<EnsClient>;
  /** Who each name is registered to: the mind's own address, checked against its account first. */
  owners(run: string, records: readonly MindRecord[]): Promise<OwnerOf>;
}

const writerFromEnv = () => writerClients(loadEnv(ensEnvSchema), new AbortController().signal);
const sepoliaWriter: EnsWriter = {
  setup: (parent) => writerFromEnv().setup(parent),
  client: async (deployment) => writerFromEnv().client(deployment),
  owners: (run, records) => mindOwners(run, loadEnv(mindSeedEnvSchema).MIND_SEED, records),
};

/** A run played without ENS has no names yet: its population is empty until `--repair --send`. */
const NO_NAMES: Population = { records: [], skipped: [] };

async function readNames(env: EnsReadEnv, deployment: EnsDeployment | null, layout: RecordLayout): Promise<Population> {
  if (deployment === null) {
    say(`No ENS names for ${layout.parent} yet. --repair --send sets up its registry and writes every mind's name from the lineage topic (Sepolia transactions from ENS_WRITER_KEY).`);
    return NO_NAMES;
  }
  try {
    const publicClient = createPublicClient({ chain: sepolia, transport: sepoliaTransport(env.SEPOLIA_RPC_URL) });
    return await readPopulation(new ViemEnsClient({ publicClient, ...deployment }), layout);
  } catch (error) {
    throw new Error(`Cannot read the ENS population of ${layout.parent}: ${describeError(error)}`);
  }
}

/** Where `--repair --send` writes: the run's deployment, with each name to be registered to its mind. */
async function repairTarget(sending: boolean, deployment: EnsDeployment | null, layout: RecordLayout, run: string, repairs: readonly Repair[], writer: EnsWriter) {
  if (!sending || deployment === null || repairs.length === 0) return null;
  return { deployment, layout, ownerOf: await writer.owners(run, repairs.map((repair) => repair.record)) };
}

/**
 * `npm run ens:check -- --run <name> [--repair [--send]]`: compares the run's names on ENS with its
 * file and with the lineage topic, read-only. `--repair` lists the names the topic would rewrite;
 * `--repair --send` writes them, first setting up the run's registry if the run was played without
 * ENS, so a finished run can be given its names afterwards.
 */
export async function ensCheck(args: string[], writer: EnsWriter = sepoliaWriter): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { run: { type: "string" }, repair: { type: "boolean", default: false }, send: { type: "boolean", default: false } },
  });
  if (values.send && !values.repair) throw new Error("--send goes with --repair");
  const run = z.string().regex(/^[a-z0-9-]{1,30}$/).safeParse(values.run);
  if (!run.success) throw new Error("--run is required: lowercase letters, digits and hyphens");
  const env = loadEnv(ensReadEnvSchema);
  const parent = `${run.data}.${env.ENS_PARENT_NAME}`;
  const dir = `runs/${run.data}`;
  const file = readRegistryFile(`${dir}/registry.json`);
  // Both commands that create these populations run on Hedera testnet.
  const layout = runLayout(parent, readDeployment("testnet"));
  // Only --repair --send sets up a run's registry, and only after the run's own file has been read.
  const sending = values.repair && values.send;
  const deployment = sending ? await ensureRunEns(parent, dir, (name) => writer.setup(name)) : readEnsDeployment(parent);
  const population = await readNames(env, deployment, layout);
  const { agrees, lines } = comparePopulation(file, population);
  for (const line of lines) say(line);
  const bids = new Map(file.map((mind) => [mind.id, mind.bid]));
  const topic = await topicCheck(run.data, (id) => bids.get(id), population);
  for (const line of topic.lines) say(line);
  if (values.repair) await repairEns(topic.repairs, await repairTarget(sending, deployment, layout, run.data, topic.repairs, writer), (saved) => writer.client(saved));
  return agrees && topic.agrees ? 0 : 1;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  ensCheck(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((error: unknown) => {
    process.stderr.write(`ens:check failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

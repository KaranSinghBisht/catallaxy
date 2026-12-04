import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createPublicClient } from "viem";
import { sepoliaTransport } from "../registry/ens/transport";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { readDeployment } from "../chain/deployment";
import type { MindRecord } from "../engine/ports";
import { readEnsDeployment } from "../registry/ens/deployment";
import { readPopulation, type Population } from "../registry/ens/restore";
import { ViemEnsClient } from "../registry/ens/viem-client";
import { mindRecordSchema } from "../registry/mind-record";
import { runLayout } from "./ens";
import { ensReadEnvSchema, loadEnv } from "./env";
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

function filePopulation(path: string): MindRecord[] {
  let records: MindRecord[];
  try {
    records = z.array(mindRecordSchema).parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    throw new Error(`Cannot read a valid population from ${path}`);
  }
  if (new Set(records.map((r) => r.id)).size !== records.length) throw new Error(`Duplicate mind ID in ${path}`);
  return records;
}

export async function ensCheck(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { run: { type: "string" }, repair: { type: "boolean", default: false }, send: { type: "boolean", default: false } },
  });
  if (values.send && !values.repair) throw new Error("--send goes with --repair");
  const run = z.string().regex(/^[a-z0-9-]{1,30}$/).safeParse(values.run);
  if (!run.success) throw new Error("--run is required: lowercase letters, digits and hyphens");
  const env = loadEnv(ensReadEnvSchema);
  const parent = `${run.data}.${env.ENS_PARENT_NAME}`;
  const deployment = readEnsDeployment(parent);
  if (deployment === null) throw new Error(`No saved ENS deployment for ${parent}`);
  const file = filePopulation(`runs/${run.data}/registry.json`);
  // Both commands that create these populations run on Hedera testnet.
  const layout = runLayout(parent, readDeployment("testnet"));
  let population: Population;
  try {
    const publicClient = createPublicClient({ chain: sepolia, transport: sepoliaTransport(env.SEPOLIA_RPC_URL) });
    population = await readPopulation(new ViemEnsClient({ publicClient, ...deployment }), layout);
  } catch (error) {
    throw new Error(`Cannot read the ENS population of ${parent}: ${describeError(error)}`);
  }
  const { agrees, lines } = comparePopulation(file, population);
  for (const line of lines) say(line);
  const bids = new Map(file.map((mind) => [mind.id, mind.bid]));
  const topic = await topicCheck(run.data, (id) => bids.get(id), population);
  for (const line of topic.lines) say(line);
  if (values.repair) await repairEns(topic.repairs, values.send ? { deployment, layout } : null);
  return agrees && topic.agrees ? 0 : 1;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  ensCheck(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((error: unknown) => {
    process.stderr.write(`ens:check failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

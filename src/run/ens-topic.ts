import type { Network } from "../chain/client";
import { readDeployment } from "../chain/deployment";
import { mirrorGet } from "../chain/mirror";
import type { EngineLog, MindRecord, RegistryPort } from "../engine/ports";
import type { EnsClient } from "../registry/ens/client";
import type { EnsDeployment } from "../registry/ens/deployment";
import type { RecordLayout } from "../registry/ens/records";
import { syncMind, type OwnerOf } from "../registry/ens/registry";
import { readPopulation, type Population } from "../registry/ens/restore";
import { sepoliaTx } from "../registry/ens/setup";
import { describeError } from "../registry/errors";
import { compareWithTopic, populationFromLineage, type Repair, type TopicComparison, type TopicPopulation } from "../registry/lineage";
import { collectRun, type LineageMsg } from "../replay/messages";
import { MirrorTopics, type MirrorGet } from "../replay/mirror";
import { ensEnvSchema, loadEnv } from "./env";
import { say } from "./report";

/**
 * ENS against the lineage topic, for `npm run ens:check` (spec §7): the topic is what happened, so
 * where ENS differs, the topic wins. Listing is read-only; `--repair --send` writes the topic's
 * version of each differing name from the writer key.
 */

/** The run's lineage messages, and any of the run's messages on the topic that do not parse. */
export async function readRunLineage(run: string, network: Network, get: MirrorGet = (path) => mirrorGet(network, path)) {
  const lineage = readDeployment(network).topics.lineage;
  if (lineage === undefined) throw new Error(`deployments/${network}.json names no lineage topic`);
  // Only the lineage topic is read.
  const entries = await new MirrorTopics({ jobs: lineage, steps: lineage, lineage }, get).read("lineage");
  const collected = collectRun({ jobs: [], steps: [], lineage: entries }, run);
  return { lineage: collected.lineage as readonly LineageMsg[], malformed: collected.malformed };
}

export function topicLines(topic: TopicPopulation, comparison: TopicComparison, malformed: readonly string[]): { agrees: boolean; lines: string[] } {
  const lines = [`ENS against the lineage topic, which wins where they differ (${topic.records.length} minds born on the topic):`];
  for (const { id, fields, record } of comparison.repairs) lines.push(`${id}\tENS ${fields.includes("missing") ? "has no name for it" : `differs in ${fields.join(", ")}`}\ttopic: ${record.role}, ${record.status}, ${record.account}`);
  for (const id of comparison.unknown) lines.push(`${id}\ton ENS but never born on the topic (names are never removed)`);
  const problems = [...topic.problems, ...malformed];
  for (const problem of problems) lines.push(`Topic problem: ${problem}`);
  const agrees = comparison.repairs.length === 0 && comparison.unknown.length === 0 && problems.length === 0;
  lines.push(`Topic check ${agrees ? "passed" : "failed"}: ${comparison.repairs.length} to repair, ${comparison.unknown.length} unknown to the topic, ${problems.length} topic problems.`);
  return { agrees, lines };
}

/** `bidOf` gives a mind's bid from the run's file: the topic does not carry bids. */
export async function topicCheck(run: string, bidOf: (id: string) => number | null | undefined, population: Population, get?: MirrorGet) {
  let read: Awaited<ReturnType<typeof readRunLineage>>;
  try {
    read = await readRunLineage(run, "testnet", get);
  } catch (error) {
    throw new Error(`Cannot read the lineage topic for ${run}: ${describeError(error)}`);
  }
  const topic = populationFromLineage(read.lineage);
  const comparison = compareWithTopic(topic, population, bidOf);
  return { ...topicLines(topic, comparison, read.malformed), repairs: comparison.repairs };
}

export interface RestartCheck {
  readonly run: string;
  readonly client: EnsClient;
  readonly layout: RecordLayout;
  /** Where repairs go: the run's ENS queue, never the run's own file. */
  readonly ens: RegistryPort;
  readonly bidOf: (id: string) => number | null | undefined;
  readonly log: EngineLog;
  readonly get?: MirrorGet;
}

/**
 * At a restart (spec §7): ENS is read back and checked against the lineage topic, and every name
 * the topic disagrees with is queued for repair. If Sepolia or the mirror node cannot be read, the
 * run goes on with a warning; the queue still brings each name up to date as minds change.
 */
export async function repairOnRestart(check: RestartCheck): Promise<number> {
  try {
    const population = await readPopulation(check.client, check.layout);
    const { repairs, lines } = await topicCheck(check.run, check.bidOf, population, check.get);
    for (const repair of repairs) await check.ens.put(repair.record);
    check.log.info("ens: restart check against the lineage topic", { queued: repairs.length, result: lines.at(-1) });
    return repairs.length;
  } catch (error) {
    check.log.warn("ens: the restart check against the lineage topic did not run", { reason: describeError(error) });
    return 0;
  }
}

export interface RepairTarget {
  readonly deployment: EnsDeployment;
  readonly layout: RecordLayout;
  /** Who a name that has to be registered is registered to; the writer when absent. */
  readonly ownerOf?: OwnerOf;
}

async function writerClient(deployment: EnsDeployment): Promise<EnsClient> {
  const { writerClients } = await import("./ens");
  return writerClients(loadEnv(ensEnvSchema), new AbortController().signal).client(deployment);
}

/** Lists the repairs, or with a target writes each one (Sepolia transactions). */
export async function repairEns(repairs: readonly Repair[], target: RepairTarget | null, clientFor = writerClient): Promise<void> {
  if (repairs.length === 0) return void say("Nothing to repair.");
  if (target === null) {
    say(`${repairs.length} names would be written from the topic. Add --send to write them (Sepolia transactions from ENS_WRITER_KEY).`);
    return;
  }
  const client = await clientFor(target.deployment);
  for (const repair of repairs) {
    const result = await syncMind(client, target.layout, repair.record, target.ownerOf);
    const tx = result.recordsTx === null ? "" : ` (${sepoliaTx(result.recordsTx)})`;
    say(`Repaired ${result.name}: ${result.changed.join(", ") || "nothing left to change"}${tx}`);
  }
}

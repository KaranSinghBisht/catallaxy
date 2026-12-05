import { join } from "node:path";
import { createPublicClient, createWalletClient, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { readDeployment, type Deployment } from "../chain/deployment";
import type { EngineLog, MindRecord, RegistryPort } from "../engine/ports";
import type { MirrorGet } from "../replay/mirror";
import { BothRegistry } from "../registry/both";
import type { EnsClient } from "../registry/ens/client";
import { readEnsDeployment, writeEnsDeployment, type EnsDeployment } from "../registry/ens/deployment";
import { layoutFor } from "../registry/ens/records";
import { describeError } from "../registry/errors";
import { EnsRegistry, type OwnerOf } from "../registry/ens/registry";
import { writeRunEns } from "../registry/ens/run-note";
import { ensureEnsSetup } from "../registry/ens/setup";
import { sepoliaTransport } from "../registry/ens/transport";
import { ViemEnsClient } from "../registry/ens/viem-client";
import type { EnsEnv, HederaEnv } from "./env";
import { say } from "./report";

interface RunEnsOptions {
  readonly env: EnsEnv;
  readonly runName: string;
  readonly dir: string;
  readonly network: HederaEnv["HEDERA_NETWORK"];
  /** The run's own registry file; its records give the bids that the lineage topic does not carry. */
  readonly file: RegistryPort & { get(id: string): MindRecord | undefined };
  readonly log: EngineLog;
  /** A restart of a run that has played before: ENS is then checked against the lineage topic. */
  readonly resumed?: boolean;
  /** How the restart check reads the mirror node; tests pass a stand-in. */
  readonly mirror?: MirrorGet;
  /** Who each new name is registered to: the mind's own address. The writer when absent. */
  readonly ownerOf?: OwnerOf;
}

export interface EnsClients {
  setup(parent: string): Promise<EnsDeployment>;
  client(deployment: EnsDeployment): EnsClient;
}

export function writerClients(env: EnsEnv, signal: AbortSignal): EnsClients {
  const transport = sepoliaTransport(env.SEPOLIA_RPC_URL, { fetchOptions: { signal } });
  const publicClient = createPublicClient({ chain: sepolia, transport });
  const key: Hex = `0x${env.ENS_WRITER_KEY.replace(/^0x/, "")}`;
  let account;
  try {
    account = privateKeyToAccount(key);
  } catch {
    throw new Error("ENS_WRITER_KEY is not a valid signing key");
  }
  const walletClient = createWalletClient({ chain: sepolia, transport, account });
  return {
    setup: async (parent) => (await ensureEnsSetup({ publicClient, walletClient, parent, say })).deployment,
    client: (deployment) => new ViemEnsClient({ publicClient, walletClient, signal, ...deployment }),
  };
}

export function runLayout(parent: string, deployment: Deployment) {
  const lineageTopic = deployment.topics.lineage;
  if (lineageTopic === undefined) throw new Error("The Hedera deployment is missing its lineage topic");
  return layoutFor({ parent, hederaNetwork: deployment.network, lineageTopic });
}

/**
 * The run's saved ENS deployment, or, when there is none, a new one set up from the writer key
 * (Sepolia transactions) and saved. Either way the run's folder gets its note for the dashboard.
 */
export async function ensureRunEns(parent: string, dir: string, setup: EnsClients["setup"], deploymentPath?: string): Promise<EnsDeployment> {
  let deployment = readEnsDeployment(parent, deploymentPath);
  if (deployment === null) {
    try {
      deployment = await setup(parent);
    } catch (error) {
      // The reason is cut to one line with any URL removed: an RPC URL can hold an API key.
      throw new Error(`ENS setup for ${parent} failed: ${describeError(error)}`);
    }
    writeEnsDeployment(deployment, deploymentPath);
  }
  writeRunEns(dir, deployment);
  return deployment;
}

export async function openRunEns(options: RunEnsOptions, clientsFor = writerClients, deploymentPath?: string) {
  const { env, dir, file, log } = options;
  const parent = `${options.runName}.${env.ENS_PARENT_NAME}`;
  const controller = new AbortController();
  const clients = clientsFor(env, controller.signal);
  const layout = runLayout(parent, readDeployment(options.network));
  const deployment = await ensureRunEns(parent, dir, (name) => clients.setup(name), deploymentPath);
  const client = clients.client(deployment);
  const owners = options.ownerOf === undefined ? {} : { ownerOf: options.ownerOf };
  const ens = new EnsRegistry({ client, layout, log, queuePath: join(dir, "ens-queue.json"), ...owners });
  if (options.resumed === true) {
    const { repairOnRestart } = await import("./ens-topic");
    const bidOf = (id: string) => file.get(id)?.bid;
    const queued = await repairOnRestart({ run: options.runName, client, layout, ens, bidOf, log, ...(options.mirror === undefined ? {} : { get: options.mirror }) });
    if (queued > 0) say(`ENS: ${queued} names queued for repair from the lineage topic.`);
  }
  const registry = new BothRegistry(file, ens, log);
  return {
    registry,
    close: async () => {
      await ens.queue.drainAndStop(120_000);
      controller.abort();
      const { pending, failed } = ens.queue.status();
      say(`ENS: ${ens.written} records written, ${pending} queued for the next start, ${failed + registry.rejected} failed.`);
    },
  };
}

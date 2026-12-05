import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PrivateKey, type Client } from "@hiero-ledger/sdk";
import { z } from "zod";
import { newClient } from "../chain/client";
import type { Hex } from "../chain/evm";
import { evmAddressOf, mindKey } from "../chain/keys";
import { mirrorAccount, mirrorBalance } from "../chain/mirror";
import { agentMind, finishMind, minds, stepsLeft, type IdentityPorts } from "../identity/agents";
import { IDENTITY_REGISTRY } from "../identity/erc8004";
import { checkOwner, runNetwork } from "../identity/owner";
import {
  actingAddress, newTransactionId, ownerOf, registerAgent, registeredAgent, setAgentUri, transferAgent, transferWentThrough,
} from "../identity/registry-client";
import { IDENTITY_FILE, readIdentity, writeIdentity, type IdentityState } from "../identity/state";
import { readEnsDeployment } from "../registry/ens/deployment";
import { readRunEns } from "../registry/ens/run-note";
import { sepoliaTx } from "../registry/ens/setup";
import { readRegistryFile } from "../registry/mind-record";
import { ensEnvSchema, hederaEnvSchema, loadEnv } from "./env";
import { say } from "./report";

/**
 * `npm run identity -- --run <name> [--limit N] [--ens] [--send]`: gives the run's living minds
 * ERC-8004 identities in the registry on Hedera testnet, paid by the funding account, and with
 * `--ens` writes the ENSIP-25 record on each mind's name (Sepolia). Without `--send` it lists the
 * work and sends nothing. Progress is kept in `runs/<run>/identity.json`.
 */

/**
 * Spike 09 paid 1.34 test HBAR to register one agent, set a 689-character URI and hand it over. A
 * mind's registration file is 830 to 1,130 characters and storing it is the dear part, so about 2.
 */
const HBAR_PER_MIND = 2;

interface Options {
  readonly run: string;
  readonly limit: number | null;
  readonly ens: boolean;
  readonly send: boolean;
}

function parse(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: { run: { type: "string" }, limit: { type: "string" }, ens: { type: "boolean", default: false }, send: { type: "boolean", default: false } },
  });
  const run = z.string().regex(/^[a-z0-9-]{1,30}$/).safeParse(values.run);
  if (!run.success) throw new Error("--run is required: lowercase letters, digits and hyphens");
  const limit = values.limit === undefined ? null : Number(values.limit);
  if (limit !== null && (!Number.isInteger(limit) || limit <= 0)) throw new Error("--limit takes a whole number above zero");
  return { run: run.data, limit, ens: values.ens, send: values.send };
}

interface Live {
  readonly client: Client;
  readonly payer: string;
  readonly registrar: Hex;
  readonly seed: string;
  readonly path: string;
}

function livePorts(live: Live, writeText: IdentityPorts["writeText"]): IdentityPorts {
  const { client, payer, registrar } = live;
  return {
    registry: {
      newTransaction: () => newTransactionId(payer),
      register: async (transactionId) => (await registerAgent(client, registrar, transactionId)).agentId,
      registered: registeredAgent,
      setUri: async (agentId, uri) => (await setAgentUri(client, registrar, agentId, uri)).transactionId,
      ownerOf,
      transfer: async (agentId, to, transactionId) => (await transferAgent(client, registrar, to, agentId, transactionId)).transactionId,
      transferred: transferWentThrough,
    },
    registrar,
    ownerFor: async (mind) => checkOwner(await mirrorAccount("testnet", mind.account), evmAddressOf(mindKey(live.seed, mind.serial, mind.run)), mind.id),
    writeText,
    save: (state) => writeIdentity(live.path, state),
  };
}

/** One Sepolia transaction per record, from ENS_WRITER_KEY, through the run's resolver. */
async function ensWriter(parent: string): Promise<NonNullable<IdentityPorts["writeText"]>> {
  const deployment = readEnsDeployment(parent);
  if (deployment === null) throw new Error(`No saved ENS deployment for ${parent}`);
  const { writerClients } = await import("./ens");
  const client = writerClients(loadEnv(ensEnvSchema), new AbortController().signal).client(deployment);
  return (name, key, value) => client.writeRecords(name, { texts: { [key]: value }, coins: {} });
}

function report(state: IdentityState, id: string): string {
  const entry = state.agents[id];
  const ens = entry?.ensRecord ? `; ENSIP-25 ${sepoliaTx(entry.ensRecord)}` : "";
  return `${id}: agent ${entry?.agentId ?? "?"}, held by ${entry?.owner ?? "?"}${ens}`;
}

export async function identity(args: string[]): Promise<number> {
  const options = parse(args);
  const dir = join("runs", options.run);
  const network = runNetwork(dir);
  if (network !== "testnet") {
    throw new Error(`${dir} ${network === null ? "has no training summary" : `was played on ${network}`}: only a testnet run's minds get identities in the registry on Hedera testnet`);
  }
  const records = readRegistryFile(join(dir, "registry.json"));
  const note = readRunEns(dir);
  if (options.ens && note === null) throw new Error(`--ens needs a run played with --ens, and ${dir} has no ens.json`);
  const env = loadEnv(hederaEnvSchema);
  if (env.HEDERA_NETWORK !== "testnet") throw new Error(`The ERC-8004 registry (${IDENTITY_REGISTRY.contractId}) is on Hedera testnet: set HEDERA_NETWORK=testnet`);
  const registrar = await actingAddress(env.HEDERA_OPERATOR_ID);
  const path = join(dir, IDENTITY_FILE);
  let state = readIdentity(path, registrar);
  const todo = minds(records, state, options.ens, options.limit);
  const living = records.filter((record) => record.status === "alive").length;
  say(`${options.run}: ${living} of ${records.length} minds alive; ${Object.keys(state.agents).length} have an ERC-8004 entry so far.`);
  for (const record of todo) say(`  ${record.id}\t${record.role}\t${record.account}\t${stepsLeft(state.agents[record.id], options.ens).join(", ")}`);
  const balance = await mirrorBalance("testnet", env.HEDERA_OPERATOR_ID);
  // Only the steps on Hedera cost test HBAR: a mind with nothing left but its ENSIP-25 record costs none.
  const onHedera = todo.filter((record) => stepsLeft(state.agents[record.id], false).length > 0).length;
  say(`About ${(onHedera * HBAR_PER_MIND).toFixed(1)} test HBAR from ${env.HEDERA_OPERATOR_ID} (it holds ${balance === null ? "?" : (balance / 1e8).toFixed(1)})${options.ens ? ", and one Sepolia transaction a mind" : ""}.`);
  if (todo.length === 0 || !options.send) {
    say(todo.length === 0 ? "Nothing to do." : "Add --send to do it.");
    return 0;
  }
  const writeText = options.ens && note !== null ? await ensWriter(note.parent) : null;
  const client = newClient("testnet", env.HEDERA_OPERATOR_ID, PrivateKey.fromStringECDSA(env.HEDERA_OPERATOR_KEY));
  try {
    const ports = livePorts({ client, payer: env.HEDERA_OPERATOR_ID, registrar, seed: env.MIND_SEED, path }, writeText);
    for (const record of todo) {
      state = await finishMind(agentMind(record, options.run, note?.parent ?? null), state, ports);
      say(report(state, record.id));
    }
  } finally {
    client.close();
  }
  return 0;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  identity(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((error: unknown) => {
    process.stderr.write(`identity failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  });
}

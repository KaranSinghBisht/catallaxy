import { isDeepStrictEqual } from "node:util";
import { createPublicClient, createWalletClient, formatEther, getAddress, labelhash, zeroAddress, type Address, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { readDeployment } from "../src/chain/deployment";
import type { EngineLog, MindRecord } from "../src/engine/ports";
import { sha256Hex } from "../src/engine/rng";
import { factoryAbi, REGISTRY_ROLES, registryAbi, SEPOLIA_ENS, STATUS } from "../src/registry/ens/contracts";
import { writeEnsDeployment, type EnsDeployment } from "../src/registry/ens/deployment";
import { fullName, hederaCoinType } from "../src/registry/ens/names";
import { predictProxyAddress, registrySalt, resolverSalt } from "../src/registry/ens/proxies";
import { fieldKey, layoutFor, type RecordLayout } from "../src/registry/ens/records";
import { EnsRegistry } from "../src/registry/ens/registry";
import { readPopulation } from "../src/registry/ens/restore";
import { ensApp, ensureEnsSetup, sepoliaAddress, sepoliaTx } from "../src/registry/ens/setup";
import { ViemEnsClient } from "../src/registry/ens/viem-client";
import { isRpcUrlList } from "../src/registry/ens/rpc-urls";
import { sepoliaTransport } from "../src/registry/ens/transport";
import { ensEnvSchema, loadEnv } from "../src/run/env";
import { createLogger } from "../src/run/log";
import { run, say } from "./lib";

/**
 * Spike 06: ENS (ENSv2 on Sepolia) end to end, through the same code the engine will use.
 *
 *   npx tsx spikes/06-ens.ts --dry-run [--writer 0x…]   read-only checks; needs no key, sends nothing
 *   npx tsx spikes/06-ens.ts                             the real thing; sends Sepolia transactions
 *
 * The real run needs SEPOLIA_RPC_URL, ENS_WRITER_KEY and ENS_PARENT_NAME in .env, the parent .eth
 * name registered to the writer, and Sepolia ETH on the writer. It works under
 * spike06.<parent>, so the minds' own names under the parent stay clean:
 *   1. reuses or deploys the writer's resolver and a subname registry for spike06.<parent>;
 *   2. registers m01 and m02 through the write queue, with every record;
 *   3. gives m01 a bid (only that record changes) and marks m02 bankrupt (status, address cleared);
 *   4. reads the population back from the chain alone and compares it;
 *   5. resolves both names through the Universal Resolver, as the ENS app and viem do.
 * The two test minds carry the project's own testnet accounts (the house and the desk), so no
 * record points at anyone else's account. Running it again is safe: names that exist are reused
 * and only records that differ are rewritten.
 */

const SPIKE_LABEL = "spike06";
const PUBLIC_RPC = "https://ethereum-sepolia-rpc.publicnode.com";

const dryRunEnv = z.object({ SEPOLIA_RPC_URL: z.string().refine(isRpcUrlList, "must be a URL, or several separated by commas").optional(), ENS_PARENT_NAME: z.string().optional() });

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function checkDeployments(client: PublicClient): Promise<void> {
  const chainId = await client.getChainId();
  if (chainId !== sepolia.id) throw new Error(`the RPC is chain ${chainId}, not Sepolia`);
  for (const [name, address] of Object.entries(SEPOLIA_ENS)) {
    const code = await client.getCode({ address });
    say(`  ${name} ${address}: ${code === undefined || code === "0x" ? "NO CODE" : `${(code.length - 2) / 2} bytes of code`}`);
  }
  const eth = await client.readContract({ address: SEPOLIA_ENS.rootRegistry, abi: registryAbi, functionName: "getSubregistry", args: ["eth"] });
  say(`  RootRegistry.getSubregistry("eth") = ${eth} (${getAddress(eth) === SEPOLIA_ENS.ethRegistry ? "the ETHRegistry, as expected" : "NOT the ETHRegistry we use"})`);
}

async function dryRun(): Promise<void> {
  const env = loadEnv(dryRunEnv);
  const client = createPublicClient({ chain: sepolia, transport: sepoliaTransport(env.SEPOLIA_RPC_URL ?? PUBLIC_RPC) });
  say(`Dry run, read-only. RPC: ${env.SEPOLIA_RPC_URL === undefined ? PUBLIC_RPC : "SEPOLIA_RPC_URL from .env"}.`);
  say("1. ENSv2 contracts on Sepolia:");
  await checkDeployments(client);
  const parent = argument("--parent") ?? env.ENS_PARENT_NAME;
  if (parent === undefined) {
    say("No parent name (set ENS_PARENT_NAME or pass --parent name.eth); stopping here.");
    return;
  }
  const label = parent.split(".")[0] ?? "";
  const id = BigInt(labelhash(label));
  const status = await client.readContract({ address: SEPOLIA_ENS.ethRegistry, abi: registryAbi, functionName: "getStatus", args: [id] });
  const owner = await client.readContract({ address: SEPOLIA_ENS.ethRegistry, abi: registryAbi, functionName: "getOwner", args: [id] });
  const subregistry = await client.readContract({ address: SEPOLIA_ENS.ethRegistry, abi: registryAbi, functionName: "getSubregistry", args: [label] });
  say(`2. ${parent}: status ${["available", "reserved", "registered"][status] ?? status}, owner ${owner}, subregistry ${subregistry}`);
  const writerText = argument("--writer");
  if (writerText === undefined) return;
  const writer = getAddress(writerText);
  const proxyLogic = await client.readContract({ address: SEPOLIA_ENS.verifiableFactory, abi: factoryAbi, functionName: "proxyLogic" });
  const predict = (salt: bigint): Address => predictProxyAddress({ factory: SEPOLIA_ENS.verifiableFactory, proxyLogic, deployer: writer, salt });
  const has = async (address: Address): Promise<string> => ((await client.getCode({ address })) ?? "0x") === "0x" ? "would be deployed" : "exists, would be reused";
  const resolver = predict(resolverSalt(writer));
  const spikeRegistry = predict(registrySalt(`${SPIKE_LABEL}.${parent}`));
  say(`3. Writer ${writer}: ${formatEther(await client.getBalance({ address: writer }))} Sepolia ETH; owns ${parent}: ${status === STATUS.registered && getAddress(owner) === writer}`);
  say(`   resolver ${resolver}: ${await has(resolver)}`);
  if (subregistry === zeroAddress) {
    say(`   registry for ${parent} ${predict(registrySalt(parent))}: ${await has(predict(registrySalt(parent)))}`);
  } else {
    const registrar = await client.readContract({ address: subregistry, abi: registryAbi, functionName: "hasRootRoles", args: [REGISTRY_ROLES.registrar, writer] });
    say(`   ${parent} already has a registry; the writer ${registrar ? "may" : "may NOT"} register names in it`);
  }
  say(`   registry for ${SPIKE_LABEL}.${parent} ${spikeRegistry}: ${await has(spikeRegistry)}`);
}

/** The engine's log, plus explorer links for every transaction the queue reports. */
function linkingLog(): EngineLog {
  const log = createLogger("spike06");
  return {
    ...log,
    info: (message, fields) => {
      log.info(message, fields);
      if (fields === undefined || message !== "ens: name up to date") return;
      if (typeof fields.registered === "string") say(`   registered ${String(fields.name)}: ${sepoliaTx(fields.registered)}`);
      if (typeof fields.recordsTx === "string") say(`   records of ${String(fields.name)} (${String(fields.changed)}): ${sepoliaTx(fields.recordsTx)}`);
    },
  };
}

function testMinds(): { first: MindRecord; second: MindRecord } {
  const testnet = readDeployment("testnet");
  if (testnet.house === undefined || testnet.desk === undefined) throw new Error("deployments/testnet.json needs the house and the desk (run spikes 01–05 first)");
  const first: MindRecord = {
    id: "m01", account: testnet.house, serial: 1, role: "powers", status: "alive", bid: null,
    generation: 0, parent: null, method: "seed", genomeHash: sha256Hex("spike 06: first test mind"),
  };
  const second: MindRecord = {
    id: "m02", account: testnet.desk, serial: 2, role: "depth", status: "alive", bid: null,
    generation: 1, parent: "m01", method: "amend", genomeHash: sha256Hex("spike 06: second test mind"),
  };
  return { first, second };
}

async function realRun(): Promise<void> {
  const env = loadEnv(ensEnvSchema);
  const key = (env.ENS_WRITER_KEY.startsWith("0x") ? env.ENS_WRITER_KEY : `0x${env.ENS_WRITER_KEY}`) as `0x${string}`;
  const account = privateKeyToAccount(key);
  const transport = sepoliaTransport(env.SEPOLIA_RPC_URL);
  const publicClient = createPublicClient({ chain: sepolia, transport });
  const walletClient = createWalletClient({ account, chain: sepolia, transport });
  if ((await publicClient.getChainId()) !== sepolia.id) throw new Error("SEPOLIA_RPC_URL is not a Sepolia endpoint");
  const balance = await publicClient.getBalance({ address: account.address });
  say(`Writer ${account.address}: ${formatEther(balance)} Sepolia ETH`);
  if (balance === 0n) throw new Error("the writer has no Sepolia ETH; fund it from a faucet first (see docs/notes/ens.md)");

  const parent = `${SPIKE_LABEL}.${env.ENS_PARENT_NAME}`;
  say(`1. Setup for ${parent}:`);
  const { deployment } = await ensureEnsSetup({ publicClient, walletClient, parent, say });
  writeEnsDeployment(deployment);
  say(`   registry ${sepoliaAddress(deployment.registry)}, resolver ${sepoliaAddress(deployment.resolver)}, from block ${deployment.fromBlock}`);

  const lineageTopic = readDeployment("testnet").topics.lineage;
  const layout = layoutFor({ parent, hederaNetwork: "testnet", ...(lineageTopic === undefined ? {} : { lineageTopic }) });
  const client = new ViemEnsClient({ publicClient, walletClient, ...deployment });
  const registry = new EnsRegistry({ client, layout, queuePath: `runs/spike06-${Date.now()}/ens-queue.json`, log: linkingLog() });
  const { first, second } = testMinds();

  say("2. Births (through the write queue):");
  await registry.put(first);
  await registry.put(second);
  await registry.queue.idle();
  say("3. A first bid for m01 and a bankruptcy for m02:");
  const finalFirst: MindRecord = { ...first, bid: 11_000_000 };
  const finalSecond: MindRecord = { ...second, status: "bankrupt" };
  await registry.put(finalFirst);
  await registry.put(finalSecond);
  await registry.queue.idle();
  const status = registry.queue.status();
  if (status.failed > 0 || status.pending > 0) throw new Error(`the queue did not finish: ${JSON.stringify(registry.queue.failures())}`);

  await readBack(publicClient, deployment, layout, [finalFirst, finalSecond]);
}

async function readBack(publicClient: PublicClient, deployment: EnsDeployment, layout: RecordLayout, expected: MindRecord[]): Promise<void> {
  say("4. The population read back from the chain alone (a read-only client):");
  const reader = new ViemEnsClient({ publicClient, ...deployment });
  const population = await readPopulation(reader, layout);
  for (const record of population.records) say(`   ${JSON.stringify(record)}`);
  for (const skipped of population.skipped) say(`   skipped ${skipped.name}: ${skipped.reason}`);
  const same = isDeepStrictEqual(population.records, expected);
  say(`   ${same ? "matches what was written" : "DOES NOT MATCH what was written"}`);

  say("5. Through the Universal Resolver (what the ENS app and viem read):");
  for (const record of expected) {
    const name = fullName(record.id, layout.parent);
    const statusText = await publicClient.getEnsText({ name, key: fieldKey(layout, "status") });
    const address = await publicClient.getEnsAddress({ name, coinType: hederaCoinType("testnet") });
    say(`   ${name}: status ${statusText ?? "(none)"}, Hedera testnet address ${address ?? "(none)"} · ${ensApp(name)}`);
  }
  if (!same) process.exitCode = 1;
}

run("spike 06", process.argv.includes("--dry-run") ? dryRun : realRun);

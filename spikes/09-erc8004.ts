import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { newClient } from "../src/chain/client";
import { clientKey } from "../src/chain/keys";
import { agentRegistrationKey } from "../src/identity/ensip25";
import { agentUri, readAgentUri, registrationFile, type RegistrationFile } from "../src/identity/erc8004";
import { actingAddress, readAgent, registerAgent, setAgentUri, transferAgent, waitForOwner } from "../src/identity/registry-client";
import { funderClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike 09: one agent in the ERC-8004 Identity Registry on Hedera testnet, as the identity command
 * registers each mind. The funding account calls `register()`, sets the agent's URI (its
 * registration file as a base64 data URI) and transfers the agent to the account it stands for.
 * That account then changes the URI itself, signing with its own key, which the registry allows
 * only its owner to do. The account is the desk's testnet client (created by spike 07), since a
 * run may be using the house and the minds.
 *
 * The transfer goes to the account's EVM address as the mirror node gives it: for an account with
 * an alias, the alias. Hedera calls contracts as the alias (the registry recorded the funding
 * account's alias as the owner of what it registered), so a token sent to the long-zero form
 * would belong to an address the account can never act as. The first attempt did that (agent 280).
 *
 *   npx tsx spikes/09-erc8004.ts
 */

const hbars = (tinybars: number): string => (tinybars / 100_000_000).toFixed(4);

/** The file for this test entry: it says plainly that it is a test, not one of the minds. */
function spikeFile(agentId: bigint, owner: string): RegistrationFile {
  const mind = { id: "spike09", serial: 0, run: "spike-09", role: "reporter", generation: 0, account: owner, alive: true, ens: null };
  return {
    ...registrationFile(mind, Number(agentId)),
    name: "catallaxy spike 09",
    description: `A test entry from Catallaxy's spike 09, not one of its minds. It belongs to the desk's testnet client account ${owner}.`,
  };
}

async function waitForUri(agentId: bigint, uri: string): Promise<string> {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const back = await readAgent(agentId);
    if (back.uri === uri) return back.owner;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("the mirror node does not show the owner's URI after 30 seconds");
}

run("spike 09", async () => {
  const env = testnetEnv();
  const clientAccount = readDeployment("testnet").client;
  if (clientAccount === undefined) throw new Error("no client account in deployments/testnet.json; run spike 07 first");
  const funder = funderClient(env);
  const owner = newClient("testnet", clientAccount, clientKey(env.MIND_SEED));
  try {
    const [from, to] = [await actingAddress(env.HEDERA_OPERATOR_ID), await actingAddress(clientAccount)];
    const registered = await registerAgent(funder, from);
    const agentId = registered.agentId;
    say(`1. register(): agent ${agentId}, fee ${hbars(registered.feeTinybars)} HBAR. ${link("transaction", registered.transactionId)}`);

    const file = spikeFile(agentId, clientAccount);
    const uriSet = await setAgentUri(funder, from, agentId, agentUri(file));
    say(`2. setAgentURI: ${agentUri(file).length} characters, fee ${hbars(uriSet.feeTinybars)} HBAR. ${link("transaction", uriSet.transactionId)}`);

    const moved = await transferAgent(funder, from, to, agentId);
    await waitForOwner(agentId, to);
    say(`3. transferFrom to ${clientAccount}'s alias ${to}: fee ${hbars(moved.feeTinybars)} HBAR. ${link("transaction", moved.transactionId)}`);

    const updated: RegistrationFile = { ...file, description: `${file.description} Updated by that account, its owner.` };
    const own = await setAgentUri(owner, to, agentId, agentUri(updated));
    say(`4. The owner sets a new URI, signing as ${clientAccount}: fee ${hbars(own.feeTinybars)} HBAR. ${link("transaction", own.transactionId)}`);

    const ownerBack = await waitForUri(agentId, agentUri(updated));
    const same = JSON.stringify(readAgentUri(agentUri(updated))) === JSON.stringify(updated);
    say(`5. Read back: owner ${ownerBack} (${ownerBack === to ? "the client's alias" : "NOT the client"}); the URI is the owner's${same ? "" : " but does not decode"}.`);
    say(`   ENSIP-25 key for this agent: ${agentRegistrationKey(agentId)}`);
    say(`   Registering one agent cost ${hbars(registered.feeTinybars + uriSet.feeTinybars + moved.feeTinybars)} HBAR in three transactions.`);
    if (ownerBack !== to || !same) throw new Error("the registry does not hold what was sent");

    const deployment = readDeployment("testnet");
    const spikes = { ...deployment.spikes, "09-register": registered.transactionId, "09-uri": uriSet.transactionId, "09-transfer": moved.transactionId, "09-owner-uri": own.transactionId, "09-agent": agentId.toString() };
    writeDeployment({ ...deployment, spikes });
  } finally {
    funder.close();
    owner.close();
  }
});

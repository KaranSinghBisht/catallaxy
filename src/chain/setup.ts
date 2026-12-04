import { AccountId, PrivateKey, type Client } from "@hiero-ledger/sdk";
import type { Topic } from "../engine/ports";
import type { HederaEnv } from "../run/env";
import { createAccount } from "./accounts";
import { newClient, type Network } from "./client";
import { readDeployment, writeDeployment } from "./deployment";
import { HederaChain } from "./hedera";
import type { Hex } from "./evm";
import { deskKey, evmAddressOf, houseKey } from "./keys";
import { mirrorAccount, waitForMirror } from "./mirror";
import { createTopic } from "./topics";

/** Finds or creates what the economy needs on a network: the house, its three topics and the desk account. */

export interface House {
  readonly client: Client;
  readonly id: AccountId;
  readonly key: PrivateKey;
}

/**
 * Finds the house by its derived key. If it does not exist, the funding account from `.env`
 * creates it with `fundTinybars`; that is the only thing the funding account ever does.
 */
export async function connectHouse(env: HederaEnv, fundTinybars: number): Promise<House & { created: string | null }> {
  const network: Network = env.HEDERA_NETWORK;
  const key = houseKey(env.MIND_SEED);
  const existing = await mirrorAccount(network, evmAddressOf(key));
  if (existing !== null && !existing.deleted) {
    return { client: newClient(network, existing.account, key), id: AccountId.fromString(existing.account), key, created: null };
  }
  const funder = newClient(network, env.HEDERA_OPERATOR_ID, PrivateKey.fromStringECDSA(env.HEDERA_OPERATOR_KEY));
  try {
    const made = await createAccount(funder, key, fundTinybars, "Catallaxy house (treasury)");
    await waitForMirror(() => mirrorAccount(network, made.accountId.toString()));
    writeDeployment({ ...readDeployment(network), house: made.accountId.toString() });
    return { client: newClient(network, made.accountId.toString(), key), id: made.accountId, key, created: made.transactionId };
  } finally {
    funder.close();
  }
}

const TOPIC_MEMOS: Record<Topic, string> = {
  jobs: "Catallaxy jobs: briefs, rule commitments, results",
  steps: "Catallaxy steps: one message per auction step",
  lineage: "Catallaxy lineage: births and deaths",
};

/** The three topics, created by the house on first use and remembered in the deployment file. */
export async function connectTopics(network: Network, house: House): Promise<Record<Topic, string>> {
  const deployment = readDeployment(network);
  const topics = { ...deployment.topics };
  for (const name of ["jobs", "steps", "lineage"] as const) {
    if (topics[name] !== undefined) continue;
    topics[name] = (await createTopic(house.client, TOPIC_MEMOS[name], house.key)).topicId.toString();
    writeDeployment({ ...readDeployment(network), topics });
  }
  const { jobs, steps, lineage } = topics;
  if (jobs === undefined || steps === undefined || lineage === undefined) throw new Error("a topic is missing");
  return { jobs, steps, lineage };
}

/** The engine's chain port on the network named in `.env`. Close `house.client` when done. */
export async function connectChain(
  env: HederaEnv,
  run: string,
  fundTinybars: number,
): Promise<{ chain: HederaChain; house: House }> {
  const house = await connectHouse(env, fundTinybars);
  const topics = await connectTopics(env.HEDERA_NETWORK, house);
  const chain = new HederaChain({
    network: env.HEDERA_NETWORK,
    client: house.client,
    house: house.id,
    houseKey: house.key,
    seed: env.MIND_SEED,
    run,
    topics,
  });
  return { chain, house };
}

export interface Desk {
  /** A client whose operator is the desk, so the desk pays for its own trades. */
  readonly client: Client;
  readonly id: AccountId;
  readonly evmAddress: Hex;
}

/**
 * Finds the desk account by its derived key, or has the house create it with `fundTinybars`.
 * The desk holds the client's money for trades and accepts any token without a prior association.
 */
export async function connectDesk(env: HederaEnv, house: House, fundTinybars: number): Promise<Desk> {
  const network: Network = env.HEDERA_NETWORK;
  const key = deskKey(env.MIND_SEED);
  const evmAddress = evmAddressOf(key) as Hex;
  const existing = await mirrorAccount(network, evmAddress);
  if (existing !== null && !existing.deleted) {
    return { client: newClient(network, existing.account, key), id: AccountId.fromString(existing.account), evmAddress };
  }
  const made = await createAccount(house.client, key, fundTinybars, "Catallaxy desk (trading account)", { acceptAnyToken: true });
  // Free contract calls go through the mirror node, which must have seen the new account first.
  await waitForMirror(() => mirrorAccount(network, made.accountId.toString()));
  writeDeployment({ ...readDeployment(network), desk: made.accountId.toString() });
  return { client: newClient(network, made.accountId.toString(), key), id: made.accountId, evmAddress };
}

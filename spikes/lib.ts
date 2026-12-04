import { AccountId, PrivateKey, type Client } from "@hiero-ledger/sdk";
import { createAccount } from "../src/chain/accounts";
import { hashscan, newClient } from "../src/chain/client";
import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { deskKey, evmAddressOf, houseKey } from "../src/chain/keys";
import { mirrorAccount, waitForMirror } from "../src/chain/mirror";
import { hbar } from "../src/engine/money";
import { describeError } from "../src/registry/errors";
import { hederaEnvSchema, loadEnv, type HederaEnv } from "../src/run/env";

/** Shared setup for the spikes. Spikes run on testnet only and print what they did, with links. */

export const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

export function testnetEnv(): HederaEnv {
  const env = loadEnv(hederaEnvSchema);
  if (env.HEDERA_NETWORK !== "testnet") throw new Error("spikes run on testnet only; set HEDERA_NETWORK=testnet");
  return env;
}

export const link = (kind: "transaction" | "account" | "topic", id: string): string => hashscan("testnet", kind, id);

/** A client paid for by the funding account from the Hedera portal. Used only to create and fund the house. */
export function funderClient(env: HederaEnv): Client {
  return newClient("testnet", env.HEDERA_OPERATOR_ID, PrivateKey.fromStringECDSA(env.HEDERA_OPERATOR_KEY));
}

/** Finds the house account by its derived key, or creates it and funds it from the funding account. */
export async function ensureHouse(env: HederaEnv, fundHbar = 200): Promise<{ id: AccountId; key: PrivateKey }> {
  const key = houseKey(env.MIND_SEED);
  const existing = await mirrorAccount("testnet", evmAddressOf(key));
  if (existing !== null && !existing.deleted) return { id: AccountId.fromString(existing.account), key };

  const funder = funderClient(env);
  try {
    const created = await createAccount(funder, key, hbar(fundHbar), "Catallaxy house (treasury)");
    writeDeployment({ ...readDeployment("testnet"), house: created.accountId.toString() });
    say(`- Created the house ${created.accountId.toString()} with ${fundHbar} HBAR: ${link("transaction", created.transactionId)}`);
    return { id: created.accountId, key };
  } finally {
    funder.close();
  }
}

/** A client whose operator is the house, so the house pays every fee. */
export async function houseClient(env: HederaEnv): Promise<{ client: Client; id: AccountId; key: PrivateKey }> {
  const house = await ensureHouse(env);
  return { client: newClient("testnet", house.id.toString(), house.key), ...house };
}

/**
 * Finds the desk account by its derived key, or has the house create it. The desk accepts any
 * token without a prior association, and pays for its own trades.
 */
export async function deskClient(env: HederaEnv, fundHbar = 25): Promise<{ client: Client; id: AccountId; key: PrivateKey }> {
  const key = deskKey(env.MIND_SEED);
  const existing = await mirrorAccount("testnet", evmAddressOf(key));
  if (existing !== null && !existing.deleted) {
    const id = AccountId.fromString(existing.account);
    return { client: newClient("testnet", existing.account, key), id, key };
  }
  const house = await houseClient(env);
  try {
    const created = await createAccount(house.client, key, hbar(fundHbar), "Catallaxy desk (trading account)", {
      acceptAnyToken: true,
    });
    writeDeployment({ ...readDeployment("testnet"), desk: created.accountId.toString() });
    say(`- Created the desk ${created.accountId.toString()} with ${fundHbar} HBAR: ${link("transaction", created.transactionId)}`);
    // Free contract calls go through the mirror node, which must have seen the new account first.
    await waitForMirror(() => mirrorAccount("testnet", created.accountId.toString()));
    return { client: newClient("testnet", created.accountId.toString(), key), id: created.accountId, key };
  } finally {
    house.client.close();
  }
}

/**
 * Runs a spike and reports failure in one line, without a stack trace. An RPC URL can hold an API
 * key and viem puts the URL and the request in its messages, so `describeError` keeps the summary.
 */
export function run(name: string, main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? `${error.name}: ${describeError(error)}` : "unknown error";
    process.stderr.write(`${name} failed: ${message}\n`);
    process.exitCode = 1;
  });
}

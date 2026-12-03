import { AccountId, PrivateKey, type Client } from "@hiero-ledger/sdk";
import { createAccount } from "../src/chain/accounts";
import { hashscan, newClient } from "../src/chain/client";
import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { evmAddressOf, houseKey } from "../src/chain/keys";
import { mirrorAccount } from "../src/chain/mirror";
import { hbar } from "../src/engine/money";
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

/** Runs a spike and reports failure without a stack trace. */
export function run(name: string, main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    process.stderr.write(`${name} failed: ${message}\n`);
    process.exitCode = 1;
  });
}

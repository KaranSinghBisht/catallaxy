import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Hex } from "../chain/evm";
import type { MirrorAccount } from "../chain/mirror";

/**
 * Checks made before a mind is given an identity, so nothing is paid for an account that is not
 * the mind's. The registry is on Hedera testnet, where the account IDs of a mainnet run belong to
 * strangers, and a retired test run's accounts are deleted while its registry file still says alive.
 */

/**
 * The mind's address: the alias its account acts as, which must be the address of the key the seed
 * derives for that mind. That proves the account is on this network and is the mind's own.
 */
export function checkOwner(account: MirrorAccount | null, expected: string, mindId: string): Hex {
  if (account === null) throw new Error(`${mindId}: its account is not on Hedera testnet`);
  if (account.deleted) throw new Error(`${mindId}: its account ${account.account} was deleted`);
  const alias = account.evm_address?.toLowerCase() ?? null;
  const want = expected.toLowerCase();
  if (alias !== want) {
    throw new Error(`${mindId}: ${account.account} acts as ${alias ?? "no EVM address"}, not ${want}, the address of the key derived for it (is the run from another network or seed?)`);
  }
  return alias as Hex;
}

const summarySchema = z.object({ network: z.enum(["testnet", "mainnet"]) });
const SUMMARY = /^summary-after-\d+\.json$/;

/** The network a run was played on, read from its newest training summary; null if it has none. */
export function runNetwork(dir: string): "testnet" | "mainnet" | null {
  if (!existsSync(dir)) return null;
  const newest = readdirSync(dir).filter((name) => SUMMARY.test(name)).sort().at(-1);
  if (newest === undefined) return null;
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(join(dir, newest), "utf8"));
  } catch {
    throw new Error(`${join(dir, newest)} is not JSON`);
  }
  const parsed = summarySchema.safeParse(value);
  if (!parsed.success) throw new Error(`${join(dir, newest)} names no network`);
  return parsed.data.network;
}

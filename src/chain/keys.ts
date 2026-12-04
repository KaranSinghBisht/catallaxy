import { createHmac } from "node:crypto";
import { PrivateKey } from "@hiero-ledger/sdk";

/**
 * Every key the engine controls is derived from one secret seed and a public label, so there is
 * no key file to lose and a restart recovers every account. The engine holds all of these keys;
 * the README says so.
 *
 * key = HMAC-SHA256(seed, "catallaxy/v1/" + label), used as a secp256k1 (ECDSA) private key.
 */

const SEED_PATTERN = /^[0-9a-fA-F]{64}$/;

export function deriveKey(seedHex: string, label: string): PrivateKey {
  if (!SEED_PATTERN.test(seedHex)) throw new Error("the seed must be 64 hex characters");
  const bytes = createHmac("sha256", Buffer.from(seedHex, "hex")).update(`catallaxy/v1/${label}`).digest();
  return PrivateKey.fromBytesECDSA(bytes);
}

/** The treasury: pays rewards, starting wealth and every fee; receives first bids, rent and swept balances. */
export const houseKey = (seedHex: string): PrivateKey => deriveKey(seedHex, "house");

/** The account whose funds the minds manage on jobs. Kept apart from the minds' own wealth. */
export const deskKey = (seedHex: string): PrivateKey => deriveKey(seedHex, "desk");

/**
 * The client whose money the desk manages. A move above the desk's limit is a payment from this
 * account, scheduled until the client signs it. The engine derives this key like every other, but
 * never signs as the client: a guarded move waits for the builder, acting as the client.
 */
export const clientKey = (seedHex: string): PrivateKey => deriveKey(seedHex, "client");

/**
 * A mind's own account. Serials are never reused within a run, so neither are keys. `run` names
 * the population (a spike, the pilot, the training run), so two runs that both start at serial 1
 * never share an account.
 */
export function mindKey(seedHex: string, serial: number, run = "main"): PrivateKey {
  if (!Number.isInteger(serial) || serial <= 0) throw new Error(`not a mind serial: ${serial}`);
  if (!/^[a-z0-9-]{1,40}$/.test(run)) throw new Error("a run name is lowercase letters, digits and hyphens");
  return deriveKey(seedHex, `mind/${run}/${serial}`);
}

/** The account's EVM address, "0x" + 40 hex characters, which is also its alias on Hedera. */
export function evmAddressOf(key: PrivateKey): string {
  return `0x${key.publicKey.toEvmAddress()}`;
}

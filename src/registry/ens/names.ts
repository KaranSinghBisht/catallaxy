import { toHex, type Hex } from "viem";
import { normalize, packetToBytes } from "viem/ens";

/**
 * Names, labels and the Hedera account formats the ENS records use. Pure functions, no network.
 */

const LABEL = /^[a-z0-9][a-z0-9-]{0,62}$/;
const HEDERA_ACCOUNT = /^(\d{1,19})\.(\d{1,19})\.(\d{1,19})$/;

export type HederaNetwork = "testnet" | "mainnet";

/** EVM chain IDs of Hedera's JSON-RPC networks: 296 testnet, 295 mainnet. */
const HEDERA_CHAIN_ID: Readonly<Record<HederaNetwork, number>> = { testnet: 296, mainnet: 295 };

export class EnsNameError extends Error {
  override readonly name = "EnsNameError";
}

/** A mind's ID as an ENS label. IDs such as "m07" are already valid labels; anything else is refused. */
export function labelFor(mindId: string): string {
  if (!LABEL.test(mindId) || normalize(mindId) !== mindId) {
    throw new EnsNameError(`mind ID "${mindId}" is not a valid ENS label (lowercase letters, digits and hyphens)`);
  }
  return mindId;
}

/** A normalized name with at least two labels, for example "catallaxy.eth" or "train.catallaxy.eth". */
export function parentName(name: string): string {
  const normalized = normalize(name);
  if (normalized !== name || name.split(".").length < 2 || !name.endsWith(".eth")) {
    throw new EnsNameError(`"${name}" is not a normalized .eth name such as catallaxy.eth`);
  }
  return name;
}

export const fullName = (label: string, parent: string): string => `${label}.${parent}`;

/** The DNS wire format every ENSv2 resolver setter takes instead of a namehash. */
export const dnsEncode = (name: string): Hex => toHex(packetToBytes(name));

/**
 * The prefix for this project's own text keys. ENSIP-5 asks service keys to use the reverse-dot
 * form of a namespace the service owns; we own the parent's .eth name, so "train.catallaxy.eth"
 * gives "eth.catallaxy" and every run under that name uses the same keys.
 */
export function serviceNamespace(parent: string): string {
  const labels = parentName(parent).split(".");
  return labels.slice(-2).reverse().join(".");
}

/** ENSIP-11: an EVM chain's coin type is 0x80000000 | chainId. Hedera testnet 2147483944, mainnet 2147483943. */
export const hederaCoinType = (network: HederaNetwork): bigint => BigInt((0x80000000 | HEDERA_CHAIN_ID[network]) >>> 0);

/** CAIP-10 account ID for Hedera (ChainAgnostic namespace "hedera"), for example "hedera:testnet:0.0.1234". */
export function caip10(network: HederaNetwork, account: string): string {
  if (!HEDERA_ACCOUNT.test(account)) throw new EnsNameError(`"${account}" is not a Hedera account ID such as 0.0.1234`);
  return `hedera:${network}:${account}`;
}

/** The account ID back from a CAIP-10 ID on the given network, or null if it is not one. */
export function fromCaip10(network: HederaNetwork, value: string): string | null {
  const prefix = `hedera:${network}:`;
  if (!value.startsWith(prefix)) return null;
  const account = value.slice(prefix.length);
  return HEDERA_ACCOUNT.test(account) ? account : null;
}

/**
 * The account's "long-zero" EVM address: shard (4 bytes), realm (8) and number (8). Hedera's
 * JSON-RPC relay and mirror node treat it as the same account as its key-derived alias.
 */
export function longZeroAddress(account: string): Hex {
  const match = HEDERA_ACCOUNT.exec(account);
  if (match === null) throw new EnsNameError(`"${account}" is not a Hedera account ID such as 0.0.1234`);
  const [shard, realm, num] = [BigInt(match[1] ?? ""), BigInt(match[2] ?? ""), BigInt(match[3] ?? "")];
  if (shard >= 2n ** 32n || realm >= 2n ** 64n || num >= 2n ** 64n) throw new EnsNameError(`"${account}" is out of range`);
  const hex = (value: bigint, bytes: number): string => value.toString(16).padStart(bytes * 2, "0");
  return `0x${hex(shard, 4)}${hex(realm, 8)}${hex(num, 8)}`;
}

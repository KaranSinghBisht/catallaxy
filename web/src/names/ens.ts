/**
 * How a Catallaxy mind's ENS records are laid out, mirrored from the engine
 * (`src/registry/ens/records.ts` and `names.ts` at the repository root). Pure functions, no network.
 */

/** A public Sepolia endpoint that answers browsers; `VITE_SEPOLIA_RPC_URL` replaces it at build time. */
export const DEFAULT_SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const ENS_APP = "https://sepolia.app.ens.domains";

/** Two test minds registered by the ENS spike (docs/notes/spikes.md, "06"): one alive, one bankrupt. */
export const SPIKE_NAMES = ["m01.spike06.catallaxy.eth", "m02.spike06.catallaxy.eth"] as const;

export type HederaNetwork = "testnet" | "mainnet";
const HEDERA_CHAIN_ID: Readonly<Record<HederaNetwork, number>> = { mainnet: 295, testnet: 296 };

/** The ENSIP-11 coin type of a Hedera network's EVM chain: 2147483944 for testnet. */
export const coinTypeOf = (network: HederaNetwork): bigint => BigInt((0x80000000 | HEDERA_CHAIN_ID[network]) >>> 0);

/** The text-record namespace: the project's name backwards, "eth.catallaxy" for any name under catallaxy.eth. */
export const namespaceOf = (name: string): string => name.split(".").slice(-2).reverse().join(".");

export const FIELDS = ["account", "serial", "role", "status", "bid", "generation", "parent", "method", "genome-hash"] as const;
export type Field = (typeof FIELDS)[number];
export const fieldKey = (name: string, field: Field): string => `${namespaceOf(name)}.${field}`;

const CAIP10 = /^hedera:(testnet|mainnet):(\d+\.\d+\.\d+)$/;

/** A CAIP-10 account such as "hedera:testnet:0.0.1234", or null. */
export function parseCaip10(value: string): { readonly network: HederaNetwork; readonly account: string } | null {
  const match = CAIP10.exec(value);
  if (match === null) return null;
  const [, network, account] = match;
  return network === undefined || account === undefined ? null : { network: network as HederaNetwork, account };
}

export const ensAppUrl = (name: string): string => `${ENS_APP}/${encodeURIComponent(name)}`;

/** A mind's full name in a run played with ENS, e.g. "m01.pilot.catallaxy.eth". */
export const mindName = (mindId: string, parent: string): string => `${mindId}.${parent}`;

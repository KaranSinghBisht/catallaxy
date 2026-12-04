import { parseAbi } from "viem";
import type { Hex } from "../chain/evm";

/**
 * ERC-8004 ("Trustless Agents") identity for the minds: each mind is an agent in the Identity
 * Registry on Hedera testnet, an ERC-721 whose token is the agent and whose token URI is the agent's
 * registration file (https://eips.ethereum.org/EIPS/eip-8004, read Sat Dec 5, 2026). The registries
 * are deployed on Hedera testnet only; the mirror node shows the Identity Registry as contract
 * 0.0.7919997 ("AgentIdentity", AGENT), a proxy in use by other agents.
 *
 * Its name links back the other way: the registration file lists the mind's ENS name, and the name
 * carries an ENSIP-25 record for the registry entry (src/identity/ensip25.ts).
 */

export const HEDERA_TESTNET_CHAIN_ID = 296;

export const IDENTITY_REGISTRY = {
  chainId: HEDERA_TESTNET_CHAIN_ID,
  contractId: "0.0.7919997",
  address: "0x8004A818BFB912233c491871b3d84c89A494BD9e" as Hex,
} as const;

/** The registry's identifier in a registration file: `{namespace}:{chainId}:{identityRegistry}`. */
export const AGENT_REGISTRY = `eip155:${IDENTITY_REGISTRY.chainId}:${IDENTITY_REGISTRY.address}`;

export const identityAbi = parseAbi([
  "function register() returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

export interface AgentMind {
  readonly id: string;
  /** The mind's serial in its run, from which its key is derived. */
  readonly serial: number;
  readonly run: string;
  readonly role: string;
  readonly generation: number;
  readonly account: string;
  readonly alive: boolean;
  /** The mind's ENS name, if the run mirrored its registry to ENS. */
  readonly ens: string | null;
}

export interface Service {
  readonly name: string;
  readonly endpoint: string;
  readonly version?: string;
}

/** The agent registration file, as ERC-8004 lays it out. */
export interface RegistrationFile {
  readonly type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";
  readonly name: string;
  readonly description: string;
  readonly image: string;
  readonly services: readonly Service[];
  readonly x402Support: boolean;
  readonly active: boolean;
  readonly registrations: readonly { readonly agentId: number; readonly agentRegistry: string }[];
  readonly supportedTrust: readonly string[];
}

const ROLE_NOUN: Readonly<Record<string, string>> = {
  reporter: "the reporter, which files the desk's memo and ends a job",
  swap: "a trader that swaps on SaucerSwap",
  liquidity: "a trader that adds liquidity on SaucerSwap",
  schedule: "a trader that proposes or cancels moves the client signs",
};

const describe = (mind: AgentMind): string =>
  `A mind in Catallaxy, an economy of minds on Hedera, in run ${mind.run} on testnet: ${ROLE_NOUN[mind.role] ?? `the ${mind.role} analyst`}, ` +
  `generation ${mind.generation}, Hedera account ${mind.account}. It bids for each step of the desk's jobs and is paid by the mind that acts after it.` +
  (mind.alive ? "" : " It went bankrupt and its account was closed.");

/** A mind's registration file, naming the agent id the registry gave it. */
export function registrationFile(mind: AgentMind, agentId: number): RegistrationFile {
  const services: Service[] = [{ name: "web", endpoint: `https://hashscan.io/testnet/account/${mind.account}` }];
  if (mind.ens !== null) services.unshift({ name: "ENS", endpoint: mind.ens, version: "v1" });
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: mind.ens ?? `catallaxy ${mind.run} ${mind.id}`,
    description: describe(mind),
    image: "",
    services,
    x402Support: false,
    active: mind.alive,
    registrations: [{ agentId, agentRegistry: AGENT_REGISTRY }],
    supportedTrust: [],
  };
}

/** The file as the token URI: a base64 data URI, which the standard allows for a file kept on chain. */
export const agentUri = (file: RegistrationFile): string => `data:application/json;base64,${Buffer.from(JSON.stringify(file), "utf8").toString("base64")}`;

/** The file back from a token URI, or null if the URI is not one this module writes. */
export function readAgentUri(uri: string): RegistrationFile | null {
  const prefix = "data:application/json;base64,";
  if (!uri.startsWith(prefix)) return null;
  return JSON.parse(Buffer.from(uri.slice(prefix.length), "base64").toString("utf8")) as RegistrationFile;
}

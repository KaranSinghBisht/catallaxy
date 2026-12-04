import type { Hex } from "../chain/evm";
import { IDENTITY_REGISTRY } from "./erc8004";

/**
 * ENSIP-25 (docs.ens.domains/ensip/25, read Sat Dec 5, 2026): an ENS name confirms that an agent
 * registry's entry is its own with the text record `agent-registration[<registry>][<agentId>]`, any
 * non-empty value, "1" by convention. `<registry>` is the registry's ERC-7930 interoperable address.
 * ENSIP-26's `agent-context` record says, in free text, what the agent is.
 */

/**
 * The ERC-7930 interoperable address (version 1) of a contract on an EIP-155 chain, in lowercase hex:
 * version 0x0001, chain type 0x0000 (eip155), the chain ID's length and the chain ID as a big-endian
 * integer of the fewest bytes (CAIP-350's eip155 profile), then the address's length (20) and bytes.
 */
export function interopAddress(chainId: number, address: Hex): Hex {
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error(`not an EIP-155 chain ID: ${chainId}`);
  const body = address.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(body)) throw new Error(`not an EVM address: ${address}`);
  const hex = chainId.toString(16);
  const reference = hex.length % 2 === 0 ? hex : `0${hex}`;
  const byte = (value: number): string => value.toString(16).padStart(2, "0");
  return `0x00010000${byte(reference.length / 2)}${reference}${byte(20)}${body}`;
}

export const REGISTRY_INTEROP = interopAddress(IDENTITY_REGISTRY.chainId, IDENTITY_REGISTRY.address);

/** The ENSIP-25 text record key for an agent in the ERC-8004 registry on Hedera testnet. */
export function agentRegistrationKey(agentId: number | bigint, registry: Hex = REGISTRY_INTEROP): string {
  const id = agentId.toString();
  if (!/^\d+$/.test(id)) throw new Error(`not an agent id: ${id}`);
  return `agent-registration[${registry}][${id}]`;
}

/** ENSIP-26's entry point for a mind: what it is, and where its registry entry is. */
export function agentContext(description: string, agentId: number | bigint): string {
  return `${description} ERC-8004 agent ${agentId.toString()} in the Identity Registry on Hedera testnet (eip155:296:${IDENTITY_REGISTRY.address}).`;
}

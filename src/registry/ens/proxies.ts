import { concat, encodeAbiParameters, getCreate2Address, keccak256, namehash, stringToHex, type Address, type Hex } from "viem";

/**
 * Where the VerifiableFactory puts a proxy, before it exists. From the docs' "Computing Addresses
 * Off-chain" (https://docs.ens.domains/ensv2/verifiable-factory) and checked against a real
 * ProxyDeployed event on Sepolia (see proxies.test.ts). The factory mixes the deployer into the
 * salt, so the same salt from two accounts gives two addresses.
 */

const VERSION = 0n;

/** The docs' salt scheme for an account's own resolver: keccak256("OwnedResolver", owner, version). */
export function resolverSalt(owner: Address): bigint {
  return BigInt(
    keccak256(
      encodeAbiParameters([{ type: "bytes32" }, { type: "address" }, { type: "uint256" }], [keccak256(stringToHex("OwnedResolver")), owner, VERSION]),
    ),
  );
}

/** The docs' salt scheme for a name's subname registry: keccak256("UserRegistry", namehash, version). */
export function registrySalt(name: string): bigint {
  return BigInt(
    keccak256(
      encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }], [keccak256(stringToHex("UserRegistry")), namehash(name), VERSION]),
    ),
  );
}

export interface ProxyAddressInput {
  readonly factory: Address;
  /** VerifiableFactory.proxyLogic(). */
  readonly proxyLogic: Address;
  readonly deployer: Address;
  readonly salt: bigint;
}

export function predictProxyAddress({ factory, proxyLogic, deployer, salt }: ProxyAddressInput): Address {
  const outerSalt: Hex = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [deployer, salt]));
  const initCode = concat(["0x3d604d80600a3d3981f3363d3d373d3d3d363d73", proxyLogic, "0x5af43d82803e903d91602b57fd5bf3", outerSalt]);
  return getCreate2Address({ from: factory, salt: outerSalt, bytecodeHash: keccak256(initCode) });
}

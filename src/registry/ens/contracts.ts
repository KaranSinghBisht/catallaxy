import { parseAbi, type Address } from "viem";

/**
 * ENSv2 on Sepolia: addresses, roles and the parts of the ABIs we call.
 *
 * Addresses: https://docs.ens.domains/learn/deployments ("Sepolia (ENSv2)", source commit
 * contracts-v2@07e55a05), re-read Fri Dec 4, 2026, and checked read-only on Sepolia (code present;
 * RootRegistry.getSubregistry("eth") is the ETHRegistry). See docs/notes/ens.md.
 * Signatures: contracts-v2@07e55a05 sources (PermissionedRegistry, UserRegistry,
 * PermissionedResolver, AbstractRecordResolver), the docs' contract reference, and decoding real
 * Sepolia logs and calls with them.
 */

export const SEPOLIA_ENS = {
  rootRegistry: "0xB458D6a3a77919449d03e7A6903C26827c1eC43f",
  ethRegistry: "0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4",
  verifiableFactory: "0xDa70306C98E97eCe36F997a21368e53298572991",
  /** The docs' UserRegistryImpl. ensjs 5.4.0 ships another (0x0822d199…), also live; both are used on chain. */
  userRegistryImpl: "0x9BD8a88719068D09ecee662f36C0E3856708366a",
  permissionedResolverImpl: "0x115eb53F0c60696633855F90b138178Fb40b2b2C",
  /** The Universal Resolver proxy; viem's `sepolia` chain ships the same address. */
  universalResolver: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
} as const satisfies Record<string, Address>;

/** Registry roles (RegistryRolesLib). Each admin role is the role shifted left by 128. */
export const REGISTRY_ROLES = {
  registrar: 1n << 0n,
  setParent: 1n << 8n,
  unregister: 1n << 12n,
  renew: 1n << 16n,
  setSubregistry: 1n << 20n,
  setResolver: 1n << 24n,
} as const;

/** Resolver roles (PermissionedResolverLib). */
export const RESOLVER_ROLES = {
  setAddress: 1n << 0n,
  setText: 1n << 4n,
} as const;

/** Every role and every admin role: one bit per nybble, as in the docs' deployment examples. */
export const ALL_ROLES = BigInt(`0x${"1".repeat(64)}`);

/** Registry status (IPermissionedRegistry.Status). */
export const STATUS = { available: 0, reserved: 1, registered: 2 } as const;

/** The largest uint64: the name never expires on its own (it still stops resolving if the parent expires). */
export const NEVER_EXPIRES = 2n ** 64n - 1n;

const eacErrors = [
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
  "error EACInvalidRoleBitmap(uint256 roleBitmap)",
] as const;

export const registryAbi = parseAbi([
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function getStatus(uint256 anyId) view returns (uint8)",
  "function getOwner(uint256 anyId) view returns (address)",
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function setResolver(uint256 anyId, address resolver)",
  "function getParent() view returns (address parent, string label)",
  "function setParent(address parent, string label)",
  "function hasRoles(uint256 anyId, uint256 roleBitmap, address account) view returns (bool)",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
  "event LabelRegistered(uint256 indexed tokenId, bytes32 indexed labelHash, string label, address owner, uint64 expiry, address indexed sender)",
  "error LabelAlreadyRegistered(string label)",
  "error LabelAlreadyReserved(string label)",
  "error LabelExpired(uint256 tokenId)",
  "error CannotSetPastExpiry(uint64 expiry)",
  ...eacErrors,
]);

export const resolverAbi = parseAbi([
  "function setText(bytes name, string key, string value)",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function multicall(bytes[] data) returns (bytes[] results)",
  "function resolve(bytes name, bytes data) view returns (bytes)",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
  "error InvalidEVMAddress(bytes addressBytes)",
  ...eacErrors,
]);

/** The resolver profiles read through `resolve(name, data)`; the node argument is ignored there. */
export const profileAbi = parseAbi([
  "function text(bytes32 node, string key) view returns (string)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
]);

export const factoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "function proxyLogic() view returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);

/** UserRegistry.initialize: root-resource grants. */
export const registryInitAbi = parseAbi(["function initialize((address account, uint256 roleBitmap)[] grants)"]);

/** PermissionedResolver.initialize: root-resource grants and calls run without role checks. */
export const resolverInitAbi = parseAbi(["function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)"]);

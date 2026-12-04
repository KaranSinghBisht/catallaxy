import {
  encodeFunctionData,
  getAddress,
  labelhash,
  zeroAddress,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type Transport,
  type WalletClient,
} from "viem";
import type { EnsDeployment } from "./deployment";
import { scanBlocks } from "./logs";
import { parentName } from "./names";
import { predictProxyAddress, registrySalt, resolverSalt } from "./proxies";
import { deployedProxies, proxyDeployedEvent, waitForBlock } from "./receipts";
import {
  ALL_ROLES,
  factoryAbi,
  NEVER_EXPIRES,
  REGISTRY_ROLES,
  registryAbi,
  registryInitAbi,
  RESOLVER_ROLES,
  resolverAbi,
  resolverInitAbi,
  SEPOLIA_ENS,
  STATUS,
} from "./contracts";

/**
 * One-time setup for a parent name on Sepolia, safe to run again: everything that exists is
 * reused, and only what is missing is sent. Both the ENS spike and runs started with --ens can send
 * setup transactions with the writer key that owns the .eth name.
 *
 * 1. The writer's PermissionedResolver: reused at its predicted address, else deployed.
 * 2. For each level of the parent, from the .eth name down: a UserRegistry as its subregistry.
 *    A .eth name must already be registered to the writer; a deeper level (for example
 *    "train" in "train.catallaxy.eth") is registered in the level above, pointing at it.
 * 3. Each new registry's canonical parent (setParent), so the name can be found from the registry.
 */

export interface EnsSetupOptions {
  readonly publicClient: PublicClient;
  readonly walletClient: WalletClient<Transport, Chain, Account>;
  /** "catallaxy.eth", or a name under it such as "train.catallaxy.eth". */
  readonly parent: string;
  readonly say?: (line: string) => void;
  /** How far back to look for an existing registry's deployment. Default 1,000,000 blocks. */
  readonly lookbackBlocks?: bigint;
  readonly logChunk?: bigint;
}

export interface SentTransaction {
  readonly what: string;
  readonly hash: Hex;
}

export interface SetupResult {
  readonly deployment: EnsDeployment;
  readonly sent: readonly SentTransaction[];
}

interface Registry {
  readonly address: Address;
  readonly fromBlock: bigint;
}


export const sepoliaTx = (hash: string): string => `https://sepolia.etherscan.io/tx/${hash}`;
export const sepoliaAddress = (address: string): string => `https://sepolia.etherscan.io/address/${address}`;
export const ensApp = (name: string): string => `https://sepolia.app.ens.domains/${name}`;

export async function ensureEnsSetup(options: EnsSetupOptions): Promise<SetupResult> {
  const setup = new Setup(options);
  const parent = parentName(options.parent);
  const resolver = await setup.ensureResolver();
  const registry = await setup.ensureRegistry(parent, resolver);
  return { deployment: { parent, registry: registry.address, resolver, fromBlock: registry.fromBlock }, sent: setup.sent };
}

class Setup {
  readonly sent: SentTransaction[] = [];
  private readonly writer: Address;
  private proxyLogic: Address | null = null;

  constructor(private readonly options: EnsSetupOptions) {
    this.writer = options.walletClient.account.address;
  }

  async ensureResolver(): Promise<Address> {
    const salt = resolverSalt(this.writer);
    const address = await this.predict(salt);
    if (await this.hasCode(address)) {
      const roles = RESOLVER_ROLES.setText | RESOLVER_ROLES.setAddress;
      const allowed = await this.options.publicClient.readContract({ address, abi: resolverAbi, functionName: "hasRootRoles", args: [roles, this.writer] });
      if (!allowed) throw new Error(`the resolver at ${address} does not let ${this.writer} set text and address records`);
      this.say(`- Reusing the writer's resolver ${address}`);
      return address;
    }
    const data = encodeFunctionData({ abi: resolverInitAbi, functionName: "initialize", args: [[{ account: this.writer, roleBitmap: ALL_ROLES }], []] });
    await this.deploy("deploy the writer's resolver", SEPOLIA_ENS.permissionedResolverImpl, salt, data, address);
    return address;
  }

  async ensureRegistry(name: string, resolver: Address): Promise<Registry> {
    const [label, ...rest] = name.split(".");
    if (label === undefined || rest.length === 0) throw new Error(`"${name}" has no parent`);
    const holder = rest.length === 1 ? SEPOLIA_ENS.ethRegistry : (await this.ensureRegistry(rest.join("."), resolver)).address;
    const existing = await this.options.publicClient.readContract({ address: holder, abi: registryAbi, functionName: "getSubregistry", args: [label] });
    if (existing !== zeroAddress) return this.reuseRegistry(name, existing, holder, label);

    const how = await this.howToAttach(holder, label, name);
    const salt = registrySalt(name);
    const address = await this.predict(salt);
    const data = encodeFunctionData({ abi: registryInitAbi, functionName: "initialize", args: [[{ account: this.writer, roleBitmap: ALL_ROLES }]] });
    const fromBlock = (await this.hasCode(address))
      ? await this.deploymentBlock(address)
      : await this.deploy(`deploy the subname registry for ${name}`, SEPOLIA_ENS.userRegistryImpl, salt, data, address);
    await this.attach(how, holder, label, name, address, resolver);
    await this.setCanonicalParent(address, holder, label);
    return { address, fromBlock };
  }

  private async reuseRegistry(name: string, address: Address, holder: Address, label: string): Promise<Registry> {
    const { publicClient } = this.options;
    const allowed = await publicClient.readContract({ address, abi: registryAbi, functionName: "hasRootRoles", args: [REGISTRY_ROLES.registrar, this.writer] });
    if (!allowed) throw new Error(`${name} already has a subname registry ${address}, and ${this.writer} may not register names in it`);
    this.say(`- Reusing the subname registry of ${name}: ${address}`);
    await this.setCanonicalParent(address, holder, label);
    return { address, fromBlock: await this.deploymentBlock(address) };
  }

  /**
   * Read-only, before anything is deployed: a registered name the writer controls gets
   * setSubregistry; a free label under one of our registries gets registered. Anything else stops
   * here, so no registry is deployed for a name it could never be attached to.
   */
  private async howToAttach(holder: Address, label: string, name: string): Promise<"setSubregistry" | "register"> {
    const { publicClient } = this.options;
    const id = BigInt(labelhash(label));
    const status = await publicClient.readContract({ address: holder, abi: registryAbi, functionName: "getStatus", args: [id] });
    if (status === STATUS.registered) {
      const allowed = await publicClient.readContract({ address: holder, abi: registryAbi, functionName: "hasRoles", args: [id, REGISTRY_ROLES.setSubregistry, this.writer] });
      if (!allowed) throw new Error(`${this.writer} may not change the subregistry of ${name}; the writer must own ${name}`);
      return "setSubregistry";
    }
    if (getAddress(holder) === getAddress(SEPOLIA_ENS.ethRegistry)) {
      throw new Error(`${name} is not registered. Register it first at ${ensApp(name)} with the writer ${this.writer} as owner`);
    }
    if (status === STATUS.reserved) throw new Error(`${name} is reserved in its parent's registry`);
    return "register";
  }

  private async attach(how: "setSubregistry" | "register", holder: Address, label: string, name: string, registry: Address, resolver: Address): Promise<void> {
    const wallet = this.options.walletClient;
    if (how === "setSubregistry") {
      const args = [BigInt(labelhash(label)), registry] as const;
      const hash = await wallet.writeContract({ address: holder, abi: registryAbi, functionName: "setSubregistry", args, chain: wallet.chain, account: wallet.account });
      await this.confirm(`attach the registry to ${name}`, hash);
      return;
    }
    const args = [label, this.writer, registry, resolver, 0n, NEVER_EXPIRES] as const;
    const hash = await wallet.writeContract({ address: holder, abi: registryAbi, functionName: "register", args, chain: wallet.chain, account: wallet.account });
    await this.confirm(`register ${name} with its own subname registry`, hash);
  }

  private async setCanonicalParent(registry: Address, holder: Address, label: string): Promise<void> {
    const { publicClient, walletClient: wallet } = this.options;
    const [parent, current] = await publicClient.readContract({ address: registry, abi: registryAbi, functionName: "getParent" });
    if (getAddress(parent) === getAddress(holder) && current === label) return;
    const allowed = await publicClient.readContract({ address: registry, abi: registryAbi, functionName: "hasRootRoles", args: [REGISTRY_ROLES.setParent, this.writer] });
    if (!allowed) {
      this.say(`- Not setting the canonical parent of ${registry}: the writer lacks the role`);
      return;
    }
    const hash = await wallet.writeContract({ address: registry, abi: registryAbi, functionName: "setParent", args: [holder, label], chain: wallet.chain, account: wallet.account });
    await this.confirm(`set the canonical parent of ${registry} to "${label}"`, hash);
  }

  private async deploy(what: string, implementation: Address, salt: bigint, data: Hex, expected: Address): Promise<bigint> {
    const wallet = this.options.walletClient;
    const hash = await wallet.writeContract({
      address: SEPOLIA_ENS.verifiableFactory,
      abi: factoryAbi,
      functionName: "deployProxy",
      args: [implementation, salt, data],
      chain: wallet.chain,
      account: wallet.account,
    });
    const receipt = await this.confirm(what, hash);
    // The receipt says where the factory put the proxy; a second read could reach a node a block behind.
    const deployed = deployedProxies(receipt.logs);
    if (!deployed.includes(getAddress(expected))) throw new Error(`${what}: the factory deployed ${deployed.join(", ") || "nothing"}, not the predicted ${expected}`);
    return receipt.blockNumber;
  }

  /** The block in which the factory deployed `address`, found in its ProxyDeployed events. */
  private async deploymentBlock(address: Address): Promise<bigint> {
    const { publicClient } = this.options;
    const head = await publicClient.getBlockNumber();
    const lookback = this.options.lookbackBlocks ?? 1_000_000n;
    const found: { block: bigint | null } = { block: null };
    await scanBlocks({ from: head > lookback ? head - lookback : 0n, to: head }, this.options.logChunk ?? 10_000n, "backward", async (piece) => {
      const logs = await publicClient.getLogs({
        address: SEPOLIA_ENS.verifiableFactory,
        event: proxyDeployedEvent,
        args: { proxyAddress: address },
        fromBlock: piece.from,
        toBlock: piece.to,
      });
      found.block = logs[0]?.blockNumber ?? null;
      return found.block !== null;
    });
    if (found.block === null) throw new Error(`could not find when ${address} was deployed in the last ${lookback} blocks`);
    return found.block;
  }

  private async confirm(what: string, hash: Hex): Promise<TransactionReceipt> {
    const { publicClient } = this.options;
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (receipt.status !== "success") throw new Error(`${what} reverted: ${sepoliaTx(hash)}`);
    this.sent.push({ what, hash });
    this.say(`- ${what}: ${sepoliaTx(hash)}`);
    // The next step reads what this one wrote.
    await waitForBlock(() => publicClient.getBlockNumber({ cacheTime: 0 }), receipt.blockNumber);
    return receipt;
  }

  private async predict(salt: bigint): Promise<Address> {
    this.proxyLogic ??= await this.options.publicClient.readContract({ address: SEPOLIA_ENS.verifiableFactory, abi: factoryAbi, functionName: "proxyLogic" });
    return predictProxyAddress({ factory: SEPOLIA_ENS.verifiableFactory, proxyLogic: this.proxyLogic, deployer: this.writer, salt });
  }

  private async hasCode(address: Address): Promise<boolean> {
    const code = await this.options.publicClient.getCode({ address });
    return code !== undefined && code !== "0x";
  }

  private say(line: string): void {
    this.options.say?.(line);
  }
}

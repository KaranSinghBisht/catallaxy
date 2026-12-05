import {
  decodeAbiParameters,
  encodeFunctionData,
  labelhash,
  namehash,
  zeroAddress,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import type { EnsClient } from "./client";
import { NEVER_EXPIRES, profileAbi, registryAbi, resolverAbi, STATUS } from "./contracts";
import { scanBlocks } from "./logs";
import { dnsEncode, fullName, parentName } from "./names";
import type { RecordKeys, RecordValues } from "./records";
import { waitForBlock } from "./receipts";

/**
 * The EnsClient on a real chain (Sepolia), through viem. Every write waits for its receipt and
 * throws if it reverted. Reads go straight to the resolver that the writes go to.
 */

export interface ViemEnsClientOptions {
  readonly publicClient: PublicClient;
  /** The writer. Leave out for read-only use, such as a restart or the dashboard. */
  readonly walletClient?: WalletClient<Transport, Chain, Account>;
  readonly parent: string;
  /** The UserRegistry that holds the minds' labels (the parent's subregistry). */
  readonly registry: Address;
  /** The PermissionedResolver the writer controls; every mind's name points at it. */
  readonly resolver: Address;
  /** The registry's deployment block: where the scan for registrations starts. */
  readonly fromBlock: bigint;
  /** Blocks per log query (halved on errors, see logs.ts). Default 10,000. */
  readonly logChunk?: bigint;
  /** How long to wait for a receipt. Default 3 minutes. */
  readonly receiptTimeoutMs?: number;
  readonly signal?: AbortSignal;
}

export class ViemEnsClient implements EnsClient {
  readonly parent: string;

  constructor(private readonly options: ViemEnsClientOptions) {
    this.parent = parentName(options.parent);
  }

  async ensureSubname(label: string, owner: Hex | null = null): Promise<Hex | null> {
    const { publicClient, registry, resolver } = this.options;
    const status = await publicClient.readContract({ address: registry, abi: registryAbi, functionName: "getStatus", args: [BigInt(labelhash(label))] });
    if (status === STATUS.registered) return null;
    if (status === STATUS.reserved) throw new Error(`${fullName(label, this.parent)} is reserved, so it cannot be registered here`);
    const wallet = this.wallet();
    const hash = await wallet.writeContract({
      address: registry,
      abi: registryAbi,
      functionName: "register",
      // No roles on the name itself: the writer's root roles keep the records up to date, and the name
      // stays where it is (ENSv2 lets a name move only if its owner holds the transfer role on it).
      args: [label, owner ?? wallet.account.address, zeroAddress, resolver, 0n, NEVER_EXPIRES],
      chain: wallet.chain,
      account: wallet.account,
    });
    await this.confirm(hash, `registering ${fullName(label, this.parent)}`);
    return hash;
  }

  async readRecords(name: string, keys: RecordKeys): Promise<RecordValues> {
    const node = namehash(name);
    const calls = [
      ...keys.texts.map((key) => encodeFunctionData({ abi: profileAbi, functionName: "text", args: [node, key] })),
      ...keys.coins.map((coin) => encodeFunctionData({ abi: profileAbi, functionName: "addr", args: [node, coin] })),
    ];
    const batch = encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [calls] });
    const raw = await this.options.publicClient.readContract({
      address: this.options.resolver,
      abi: resolverAbi,
      functionName: "resolve",
      args: [dnsEncode(name), batch],
    });
    const [parts] = decodeAbiParameters([{ type: "bytes[]" }], raw);
    if (parts.length !== calls.length) throw new Error(`the resolver answered ${parts.length} of ${calls.length} reads for ${name}`);
    const texts: Record<string, string> = {};
    keys.texts.forEach((key, i) => {
      texts[key] = decodeAbiParameters([{ type: "string" }], parts[i] ?? "0x")[0];
    });
    const coins: Record<string, Hex> = {};
    keys.coins.forEach((coin, i) => {
      coins[coin.toString()] = decodeAbiParameters([{ type: "bytes" }], parts[keys.texts.length + i] ?? "0x")[0];
    });
    return { texts, coins };
  }

  async writeRecords(name: string, values: RecordValues): Promise<Hex> {
    const dns = dnsEncode(name);
    const calls = [
      ...Object.entries(values.texts).map(([key, value]) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns, key, value] })),
      ...Object.entries(values.coins).map(([coin, value]) =>
        encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [dns, BigInt(coin), value] }),
      ),
    ];
    if (calls.length === 0) throw new Error(`nothing to write for ${name}`);
    const wallet = this.wallet();
    const hash = await wallet.writeContract({
      address: this.options.resolver,
      abi: resolverAbi,
      functionName: "multicall",
      args: [calls],
      chain: wallet.chain,
      account: wallet.account,
    });
    await this.confirm(hash, `writing ${calls.length} records on ${name}`);
    return hash;
  }

  async listLabels(): Promise<readonly string[]> {
    const { publicClient, registry } = this.options;
    const seen = new Set<string>();
    for (const label of await this.registeredLabels()) seen.add(label);
    const current: string[] = [];
    for (const label of seen) {
      const status = await publicClient.readContract({ address: registry, abi: registryAbi, functionName: "getStatus", args: [BigInt(labelhash(label))] });
      if (status === STATUS.registered) current.push(label);
    }
    return current;
  }

  /** Every label in LabelRegistered events from `fromBlock` to the head, oldest first. */
  private async registeredLabels(): Promise<string[]> {
    const { publicClient, registry, fromBlock } = this.options;
    const event = registryAbi.find((item) => item.type === "event" && item.name === "LabelRegistered");
    if (event === undefined || event.type !== "event") throw new Error("LabelRegistered is missing from the registry ABI");
    const head = await publicClient.getBlockNumber();
    const labels: string[] = [];
    await scanBlocks({ from: fromBlock, to: head }, this.options.logChunk ?? 10_000n, "forward", async (piece) => {
      const logs = await publicClient.getLogs({ address: registry, event, fromBlock: piece.from, toBlock: piece.to });
      for (const log of logs) if (log.args.label !== undefined) labels.push(log.args.label);
      return false;
    });
    return labels;
  }

  private wallet(): WalletClient<Transport, Chain, Account> {
    if (this.options.walletClient === undefined) throw new Error("this ENS client is read-only: no writer key was given");
    return this.options.walletClient;
  }

  private async confirm(hash: Hex, what: string): Promise<void> {
    const { publicClient } = this.options;
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: this.options.receiptTimeoutMs ?? 180_000, signal: this.options.signal });
    if (receipt.status !== "success") throw new Error(`${what} reverted in transaction ${hash}`);
    // The queue's next step reads what this one wrote.
    await waitForBlock(() => publicClient.getBlockNumber({ cacheTime: 0 }), receipt.blockNumber);
  }
}

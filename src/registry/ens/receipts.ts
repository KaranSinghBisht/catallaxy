import { getAddress, parseAbiItem, parseEventLogs, type Address, type Log } from "viem";
import { SEPOLIA_ENS } from "./contracts";

/**
 * Reading just after a write. Public endpoints spread requests over several nodes, and a read made
 * just after a receipt can reach one that is a block behind. On Sat Dec 5 (~12:20 AM IST) the ENS
 * spike's check for a registry deployed one block earlier found no code there, and the spike
 * stopped although the deployment had worked.
 */

export const proxyDeployedEvent = parseAbiItem("event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)");

/** The proxies the VerifiableFactory deployed in a transaction, read from its receipt's logs alone. */
export function deployedProxies(logs: readonly Log[]): Address[] {
  const factory = getAddress(SEPOLIA_ENS.verifiableFactory);
  return parseEventLogs({ abi: [proxyDeployedEvent], logs: [...logs], eventName: "ProxyDeployed" })
    .filter((log) => getAddress(log.address) === factory)
    .map((log) => getAddress(log.args.proxyAddress));
}

export interface CatchUpOptions {
  readonly pollMs?: number;
  readonly timeoutMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until two reads in a row report at least `block`, so the next read sees what was written. */
export async function waitForBlock(readBlock: () => Promise<bigint>, block: bigint, options: CatchUpOptions = {}): Promise<void> {
  const pollMs = options.pollMs ?? 1_000;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const sleep = options.sleep ?? pause;
  let streak = 0;
  for (let waited = 0; ; waited += pollMs) {
    streak = (await readBlock()) >= block ? streak + 1 : 0;
    if (streak === 2) return;
    if (waited >= timeoutMs) throw new Error(`the Sepolia endpoint had not reached block ${block} after ${timeoutMs / 1000} s`);
    await sleep(pollMs);
  }
}

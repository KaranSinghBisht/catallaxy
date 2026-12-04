import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import type { NameReader } from "./resolveName";

/**
 * Reads ENS on Sepolia the way the ENS app and viem do: through the Universal Resolver. Loaded only
 * when a name is looked up, so the rest of the dashboard does not carry viem.
 */
export function viemReader(url: string): NameReader {
  const client = createPublicClient({ chain: sepolia, transport: http(url, { retryCount: 1, timeout: 15_000 }) });
  return {
    normalize,
    text: (name, key) => client.getEnsText({ name, key }),
    address: (name, coinType) => client.getEnsAddress({ name, coinType }),
  };
}

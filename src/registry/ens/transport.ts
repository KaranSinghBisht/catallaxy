import { fallback, http, type HttpTransportConfig, type Transport } from "viem";
import { isRpcUrlList, rpcUrls } from "./rpc-urls";

/**
 * The transport for Sepolia. With several endpoints, a request goes to the first and moves on only
 * when an endpoint refuses it (viem's `fallback`); a revert is an answer and is never sent elsewhere.
 * Public endpoints each refuse something: publicnode sends transactions but has pruned old logs,
 * and Tenderly's public gateway keeps the logs but answered a transaction with HTTP 429 (Sat Dec 5,
 * ~12:15 AM IST). Listing publicnode first keeps nonces, sends and receipts on one node.
 */
export function sepoliaTransport(value: string, config: HttpTransportConfig = {}): Transport {
  if (!isRpcUrlList(value)) throw new Error("SEPOLIA_RPC_URL must be a URL, or several separated by commas");
  const [first, ...rest] = rpcUrls(value).map((url) => http(url, config));
  if (first === undefined) throw new Error("SEPOLIA_RPC_URL holds no URL");
  return rest.length === 0 ? first : fallback([first, ...rest]);
}

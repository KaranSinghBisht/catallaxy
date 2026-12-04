/**
 * `SEPOLIA_RPC_URL` holds one endpoint, or several separated by commas that are tried in order
 * (see `transport.ts`). Kept free of viem so the environment check can use it cheaply.
 */

export function rpcUrls(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function isWebUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === "https:" || protocol === "http:";
}

/** At least one URL, and every part an http(s) URL. */
export function isRpcUrlList(value: string): boolean {
  const urls = rpcUrls(value);
  return urls.length > 0 && urls.every(isWebUrl);
}

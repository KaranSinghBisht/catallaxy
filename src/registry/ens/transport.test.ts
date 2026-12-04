import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createPublicClient } from "viem";
import { sepolia } from "viem/chains";
import { afterEach, describe, expect, it } from "vitest";
import { isRpcUrlList, rpcUrls } from "./rpc-urls";
import { sepoliaTransport } from "./transport";

describe("the Sepolia endpoints setting", () => {
  it("takes one URL or several separated by commas", () => {
    expect(rpcUrls(" https://a.example , https://b.example/key ,")).toEqual(["https://a.example", "https://b.example/key"]);
    expect(isRpcUrlList("https://a.example")).toBe(true);
    expect(isRpcUrlList("https://a.example,http://127.0.0.1:8545")).toBe(true);
    expect(isRpcUrlList(" , ")).toBe(false);
    expect(isRpcUrlList("https://a.example,not a url")).toBe(false);
    expect(isRpcUrlList("ftp://a.example")).toBe(false);
    expect(() => sepoliaTransport("not a url")).toThrow(/must be a URL, or several separated by commas/);
  });
});

describe("a request that an endpoint refuses", () => {
  const servers: Server[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) server.close();
  });

  /** A stand-in JSON-RPC endpoint that records the methods it was asked for. */
  async function endpoint(answer: (method: string) => { status: number; reply: Record<string, unknown> }): Promise<{ url: string; methods: string[] }> {
    const methods: string[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const call = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { id: number; method: string };
        methods.push(call.method);
        const { status, reply } = answer(call.method);
        res.statusCode = status;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(status === 200 ? { jsonrpc: "2.0", id: call.id, ...reply } : reply));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, methods };
  }

  it("goes to the next endpoint when one answers 429", async () => {
    const limited = await endpoint(() => ({ status: 429, reply: { error: "rate limit exceeded" } }));
    const open = await endpoint(() => ({ status: 200, reply: { result: "0xaa36a7" } }));
    const client = createPublicClient({ chain: sepolia, transport: sepoliaTransport(`${limited.url},${open.url}`, { retryCount: 0 }) });
    expect(await client.getChainId()).toBe(sepolia.id);
    expect(limited.methods).toEqual(["eth_chainId"]);
    expect(open.methods).toEqual(["eth_chainId"]);
  });

  it("goes to the next endpoint when one has pruned the logs asked for", async () => {
    const pruned = await endpoint(() => ({ status: 200, reply: { error: { code: -32000, message: "pruned history unavailable" } } }));
    const archive = await endpoint(() => ({ status: 200, reply: { result: [] } }));
    const client = createPublicClient({ chain: sepolia, transport: sepoliaTransport(`${pruned.url},${archive.url}`, { retryCount: 0 }) });
    expect(await client.getLogs({ fromBlock: 1n, toBlock: 2n })).toEqual([]);
    expect(archive.methods).toEqual(["eth_getLogs"]);
  });

  it("never sends a revert to another endpoint", async () => {
    const reverting = await endpoint(() => ({ status: 200, reply: { error: { code: 3, message: "execution reverted" } } }));
    const other = await endpoint(() => ({ status: 200, reply: { result: "0x" } }));
    const client = createPublicClient({ chain: sepolia, transport: sepoliaTransport(`${reverting.url},${other.url}`, { retryCount: 0 }) });
    await expect(client.call({ to: "0x0000000000000000000000000000000000000001", data: "0x" })).rejects.toThrow(/revert/i);
    expect(other.methods).toEqual([]);
  });
});

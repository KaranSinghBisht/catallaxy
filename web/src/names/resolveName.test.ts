import { describe, expect, it } from "vitest";
import { coinTypeOf, fieldKey, mindName, namespaceOf, parseCaip10 } from "./ens";
import { looksLikeName, resolveName, type NameReader } from "./resolveName";

const ALIVE = "m01.spike06.catallaxy.eth";
const DEAD = "m02.spike06.catallaxy.eth";

/** A stand-in for Sepolia: text records and Hedera testnet addresses by name. */
function reader(names: Record<string, { texts: Record<string, string>; address?: string }>, fail?: Error): NameReader & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    normalize: (name) => {
      if (name.includes("_")) throw new Error("disallowed character");
      return name;
    },
    text: async (name, key) => {
      if (fail !== undefined) throw fail;
      asked.push(key);
      const value = names[name]?.texts[key];
      return value === undefined || value === "" ? null : value;
    },
    address: async (name, coinType) => {
      expect(coinType).toBe(coinTypeOf("testnet"));
      return names[name]?.address ?? null;
    },
  };
}

const record = (status: string, extra: Record<string, string> = {}): Record<string, string> => ({
  "eth.catallaxy.account": "hedera:testnet:0.0.11719025",
  "eth.catallaxy.serial": "1",
  "eth.catallaxy.role": "powers",
  "eth.catallaxy.status": status,
  "eth.catallaxy.generation": "0",
  "eth.catallaxy.method": "seed",
  "eth.catallaxy.genome-hash": "6e31",
  description: "A Catallaxy mind",
  ...extra,
});

describe("the record layout", () => {
  it("matches the engine's keys, coin type and account format", () => {
    expect(namespaceOf("m01.pilot.catallaxy.eth")).toBe("eth.catallaxy");
    expect(fieldKey(ALIVE, "genome-hash")).toBe("eth.catallaxy.genome-hash");
    expect(coinTypeOf("testnet")).toBe(2147483944n);
    expect(coinTypeOf("mainnet")).toBe(2147483943n);
    expect(parseCaip10("hedera:testnet:0.0.5")).toEqual({ network: "testnet", account: "0.0.5" });
    expect(parseCaip10("hedera:previewnet:0.0.5")).toBeNull();
    expect(mindName("m07", "pilot.catallaxy.eth")).toBe("m07.pilot.catallaxy.eth");
  });

  it("recognises the shape of an ENS name", () => {
    expect(looksLikeName(" M01.Spike06.Catallaxy.eth ")).toBe(true);
    expect(looksLikeName("catallaxy")).toBe(false);
  });
});

describe("resolving a name", () => {
  it("reads an alive mind's records and its Hedera address", async () => {
    const chain = reader({ [ALIVE]: { texts: record("alive", { "eth.catallaxy.bid": "11000000" }), address: "0x0000000000000000000000000000000000b2d171" } });
    const result = await resolveName("  M01.Spike06.Catallaxy.eth ", chain);
    expect(result).toEqual({
      status: "resolved",
      record: {
        name: ALIVE, network: "testnet", account: "0.0.11719025", role: "powers", status: "alive", serial: 1, generation: 0,
        bid: 11_000_000, parent: null, method: "seed", genomeHash: "6e31", description: "A Catallaxy mind",
        evmAddress: "0x0000000000000000000000000000000000b2d171",
      },
    });
  });

  it("shows a bankrupt mind with its parent and without an address", async () => {
    const chain = reader({ [DEAD]: { texts: record("bankrupt", { "eth.catallaxy.parent": ALIVE, "eth.catallaxy.generation": "1" }) } });
    const result = await resolveName(DEAD, chain);
    expect(result.status === "resolved" && result.record).toMatchObject({ status: "bankrupt", parent: ALIVE, generation: 1, bid: null, evmAddress: null });
  });

  it("finds nothing for a name without a mind's account, such as a run's own name", async () => {
    expect(await resolveName("spike06.catallaxy.eth", reader({}))).toEqual({ status: "not-found", name: "spike06.catallaxy.eth" });
  });

  it("says why records do not make a mind", async () => {
    const odd = reader({ [ALIVE]: { texts: record("sleeping") } });
    expect(await resolveName(ALIVE, odd)).toEqual({ status: "not-a-mind", name: ALIVE, reason: 'its status record is "sleeping", not alive or bankrupt' });
    expect((await resolveName("bad_name.catallaxy.eth", odd)).status).toBe("not-a-mind");
  });

  it("reports an unreachable endpoint in one line without its URL", async () => {
    const failing = reader({}, new Error("HTTP request failed.\n\nURL: https://rpc.example/secret-key\nRequest body: {}"));
    expect(await resolveName(ALIVE, failing)).toEqual({ status: "unreachable", name: ALIVE, reason: "HTTP request failed." });
    const plain = reader({}, new Error("timeout at https://rpc.example/secret-key"));
    expect(await resolveName(ALIVE, plain)).toEqual({ status: "unreachable", name: ALIVE, reason: "timeout at <url>" });
  });
});

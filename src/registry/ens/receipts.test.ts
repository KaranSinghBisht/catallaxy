import type { Log } from "viem";
import { describe, expect, it } from "vitest";
import { deployedProxies, waitForBlock } from "./receipts";

/** The factory's log in the receipt of a real deployment on Sepolia (Sat Dec 5, block 12271212). */
const deployment = {
  address: "0xda70306c98e97ece36f997a21368e53298572991",
  topics: [
    "0x0a2c575ff341b41da136c9ccae74ec230a927a024d18f0dccf46d123f28f5f54",
    "0x0000000000000000000000000ccb724bcb413e3a5db8ea6e46df47ebaf54e595",
    "0x000000000000000000000000e649a564fd61400790f1e77b03d85bd6e9722774",
  ],
  data: "0x675c56b65e40865d8f047ae7213ef446f72dc191285774a9f448868fc5ab58230000000000000000000000009bd8a88719068d09ecee662f36c0e3856708366a",
  blockNumber: 12271212n,
  blockHash: null,
  transactionHash: "0x0c28c04b9490cfbf715ddfc33b237e8bb54dca68ea5bd1eedb244c5b3f829288",
  transactionIndex: null,
  logIndex: 321,
  removed: false,
} as unknown as Log;

describe("what a deployment's receipt proves", () => {
  it("names the proxy the factory deployed", () => {
    expect(deployedProxies([deployment])).toEqual(["0xe649A564fD61400790f1E77B03d85Bd6E9722774"]);
  });

  it("ignores the same event from any other contract, and a receipt without it", () => {
    expect(deployedProxies([{ ...deployment, address: "0x0000000000000000000000000000000000000001" } as Log])).toEqual([]);
    expect(deployedProxies([])).toEqual([]);
  });
});

describe("waiting for the endpoint to reach a block", () => {
  const reader = (blocks: readonly bigint[]) => {
    const seen = { reads: 0 };
    const read = async (): Promise<bigint> => blocks[Math.min(seen.reads++, blocks.length - 1)] ?? 0n;
    return { seen, read };
  };
  const instant = { sleep: async () => undefined };

  it("needs two reads in a row at or past the block", async () => {
    const { seen, read } = reader([10n, 12n, 11n, 12n, 13n]);
    await waitForBlock(read, 12n, instant);
    expect(seen.reads).toBe(5);
  });

  it("gives up with a clear error when the endpoint stays behind", async () => {
    const { seen, read } = reader([10n]);
    await expect(waitForBlock(read, 12n, { ...instant, pollMs: 1_000, timeoutMs: 3_000 })).rejects.toThrow(/had not reached block 12 after 3 s/);
    expect(seen.reads).toBe(4);
  });
});

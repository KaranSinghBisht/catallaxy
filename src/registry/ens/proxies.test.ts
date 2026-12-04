import { getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { SEPOLIA_ENS } from "./contracts";
import { scanBlocks, type BlockRange } from "./logs";
import { predictProxyAddress, registrySalt, resolverSalt } from "./proxies";

/**
 * Vectors from real VerifiableFactory ProxyDeployed events on Sepolia, read on Dec 4, 2026
 * (read-only, through a public RPC). proxyLogic() returned PROXY_LOGIC.
 */
const PROXY_LOGIC = "0xC41576B4B809B99CF0fF2e5B41b4F147cd9b6BDd";
const factory = SEPOLIA_ENS.verifiableFactory;

describe("VerifiableFactory proxy addresses", () => {
  it("predicts a proxy's address from its deployer and salt (block 12249570)", () => {
    const salt = 64579854875102036066559394488779519817047215724035584222988050749893106019779n;
    const deployer = "0x27b7764d901cAA0f74Bd38dA51A15f9C61726e31";
    expect(predictProxyAddress({ factory, proxyLogic: PROXY_LOGIC, deployer, salt })).toBe("0xBBa3b661a3A1adbCAb43b078f79F36770d190300");
  });

  it("uses the docs' UserRegistry salt: levly.eth's subregistry (block 12268239)", () => {
    const deployer = "0xaAE33ef3d54bCef9816683DBd401a3AdF43C0AB8";
    expect(predictProxyAddress({ factory, proxyLogic: PROXY_LOGIC, deployer, salt: registrySalt("levly.eth") })).toBe(
      "0x4Eb9651498d24abc6EBDa55097273a87A405f227",
    );
  });

  it("uses the docs' OwnedResolver salt: an account's own resolver (block 12249683)", () => {
    const deployer = "0xB0dda1301ea21e9776B2660203beb7363025753b";
    expect(predictProxyAddress({ factory, proxyLogic: PROXY_LOGIC, deployer, salt: resolverSalt(deployer) })).toBe(
      "0x76FE43b4874211Ff4d0605cD660Af4AbF35c3e0d",
    );
  });

  it("keeps every Sepolia address in checksum form", () => {
    for (const address of Object.values(SEPOLIA_ENS)) expect(getAddress(address)).toBe(address);
  });
});

describe("scanning blocks for logs", () => {
  it("covers the range in order, in either direction", async () => {
    const forward: BlockRange[] = [];
    await scanBlocks({ from: 0n, to: 24n }, 10n, "forward", async (piece) => (forward.push(piece), false));
    expect(forward).toEqual([{ from: 0n, to: 9n }, { from: 10n, to: 19n }, { from: 20n, to: 24n }]);
    const backward: BlockRange[] = [];
    await scanBlocks({ from: 5n, to: 24n }, 10n, "backward", async (piece) => (backward.push(piece), false));
    expect(backward).toEqual([{ from: 15n, to: 24n }, { from: 5n, to: 14n }]);
  });

  it("stops early when asked", async () => {
    let calls = 0;
    await scanBlocks({ from: 0n, to: 1_000n }, 100n, "backward", async () => (calls += 1) === 2);
    expect(calls).toBe(2);
  });

  it("halves the piece when the RPC refuses a range, and gives up below 32 blocks", async () => {
    const seen: bigint[] = [];
    await scanBlocks({ from: 0n, to: 199n }, 200n, "forward", async (piece) => {
      const size = piece.to - piece.from + 1n;
      seen.push(size);
      if (size > 50n) throw new Error("range too large");
      return false;
    });
    expect(seen.slice(0, 3)).toEqual([200n, 100n, 50n]);
    await expect(
      scanBlocks({ from: 0n, to: 99n }, 100n, "forward", async () => {
        throw new Error("rpc down");
      }),
    ).rejects.toThrow("rpc down");
  });
});

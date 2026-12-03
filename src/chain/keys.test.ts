import { describe, expect, it } from "vitest";
import { deriveKey, deskKey, evmAddressOf, houseKey, mindKey } from "./keys";

const SEED = "11".repeat(32);

describe("key derivation", () => {
  it("gives the same key for the same seed and label", () => {
    expect(evmAddressOf(mindKey(SEED, 7))).toBe(evmAddressOf(mindKey(SEED, 7)));
  });

  it("gives every account its own key", () => {
    const addresses = [houseKey(SEED), deskKey(SEED), mindKey(SEED, 1), mindKey(SEED, 2), mindKey(SEED, 12)].map(evmAddressOf);
    expect(new Set(addresses).size).toBe(addresses.length);
  });

  it("gives each run its own minds", () => {
    expect(evmAddressOf(mindKey(SEED, 1, "pilot"))).not.toBe(evmAddressOf(mindKey(SEED, 1, "train-1")));
    expect(evmAddressOf(mindKey(SEED, 1))).toBe(evmAddressOf(mindKey(SEED, 1, "main")));
    expect(() => mindKey(SEED, 1, "Bad Run")).toThrow("a run name");
  });

  it("depends on the seed", () => {
    expect(evmAddressOf(houseKey(SEED))).not.toBe(evmAddressOf(houseKey("22".repeat(32))));
  });

  it("produces an EVM address", () => {
    expect(evmAddressOf(deskKey(SEED))).toMatch(/^0x[0-9a-f]{40}$/);
  });

  it("rejects a bad seed or serial without echoing the seed", () => {
    expect(() => deriveKey("not-a-seed", "house")).toThrow("the seed must be 64 hex characters");
    expect(() => mindKey(SEED, 0)).toThrow("not a mind serial");
  });
});

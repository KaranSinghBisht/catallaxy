import { expect, it } from "vitest";
import { evmAddressOf, mindKey } from "../chain/keys";
import type { MirrorAccount } from "../chain/mirror";
import type { MindRecord } from "../engine/ports";
import { mindOwners } from "./ens-owners";

const seed = "ab".repeat(32);
const record = (id: string, serial: number, status: MindRecord["status"] = "alive"): MindRecord => ({
  id, account: `0.0.${100 + serial}`, serial, role: "holders", status, bid: null, generation: 0, parent: null, method: "seed", genomeHash: "a".repeat(64),
});
const addressOf = (serial: number, run = "late") => evmAddressOf(mindKey(seed, serial, run)).toLowerCase();
const account = (id: string, evm: string | null, deleted = false): MirrorAccount => ({ account: id, deleted, evm_address: evm, balance: { balance: 0 } });

it("gives each mind its own address, a bankrupt one's included, once each has been checked", async () => {
  const minds = [record("m01", 1), record("m02", 2, "bankrupt")];
  const accounts: Record<string, MirrorAccount> = {
    "0.0.101": account("0.0.101", addressOf(1).toUpperCase().replace("0X", "0x")),
    "0.0.102": account("0.0.102", addressOf(2), true),
  };
  const ownerOf = await mindOwners("late", seed, minds, async (id) => accounts[id] ?? null);
  expect(minds.map(ownerOf)).toEqual([addressOf(1), addressOf(2)]);
  expect(() => ownerOf(record("m03", 3))).toThrow("m03's address was not checked");
});

it("refuses a run whose accounts are not the minds' keys, or not on testnet, before anything is written", async () => {
  const other = addressOf(1, "another-run");
  await expect(mindOwners("late", seed, [record("m01", 1)], async () => account("0.0.101", other))).rejects.toThrow(
    `m01: 0.0.101 acts as ${other}, not ${addressOf(1)}, the address of the key derived for it (is the seed the run's?)`,
  );
  await expect(mindOwners("late", seed, [record("m01", 1)], async () => account("0.0.101", null))).rejects.toThrow("acts as no EVM address");
  await expect(mindOwners("late", seed, [record("m01", 1)], async () => null)).rejects.toThrow("m01: its account 0.0.101 is not on Hedera testnet");
});

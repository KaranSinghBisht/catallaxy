import { describe, expect, it, vi } from "vitest";
import type { MindRecord } from "../engine/ports";
import { FakeEnsClient } from "../registry/ens/fake-client";
import { encodeMind, keysOf, layoutFor } from "../registry/ens/records";
import type { EnsDeployment } from "../registry/ens/deployment";
import { repairEns } from "./ens-topic";
import { say } from "./report";

vi.mock("./report", () => ({ say: vi.fn() }));

const parent = "pilot.base.eth";
const layout = layoutFor({ parent, hederaNetwork: "testnet" });
const mind: MindRecord = {
  id: "m01", role: "depth", status: "alive", serial: 1, account: "0.0.8",
  generation: 0, parent: null, genomeHash: "a".repeat(64), bid: 11_000_000, method: "seed",
};
const deployment: EnsDeployment = { parent, resolver: "0x0000000000000000000000000000000000000001", registry: "0x0000000000000000000000000000000000000002", fromBlock: 1n };

describe("repairing ENS from the topic", () => {
  it("writes the topic's version of each differing name, and only what differs", async () => {
    const fake = new FakeEnsClient(parent);
    await fake.ensureSubname("m01");
    await fake.writeRecords(`m01.${parent}`, encodeMind(mind, layout));
    const repairs = [
      { id: "m01", fields: ["status"], record: { ...mind, status: "bankrupt" as const } },
      { id: "m02", fields: ["missing"], record: { ...mind, id: "m02", serial: 2, account: "0.0.9" } },
    ];
    await repairEns(repairs, { deployment, layout }, async () => fake);
    expect(say).toHaveBeenCalledWith(expect.stringMatching(/^Repaired m01\.pilot\.base\.eth: [^,]*status/));
    expect(say).toHaveBeenCalledWith(expect.stringMatching(/^Repaired m02\.pilot\.base\.eth: /));
    const read = await fake.readRecords(`m01.${parent}`, keysOf(layout));
    expect(Object.values(read.texts)).toContain("bankrupt");
  });

  it("says when there is nothing to repair, and never opens a writer for it", async () => {
    const clientFor = vi.fn();
    await repairEns([], { deployment, layout }, clientFor);
    expect(say).toHaveBeenLastCalledWith("Nothing to repair.");
    expect(clientFor).not.toHaveBeenCalled();
  });
});

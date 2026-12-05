import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MindRecord } from "../../engine/ports";
import { sha256Hex } from "../../engine/rng";
import { silentLogger } from "../../run/log";
import { FakeEnsClient } from "./fake-client";
import { encodeMind, layoutFor } from "./records";
import { EnsRegistry, syncMind } from "./registry";
import { readPopulation } from "./restore";

const PARENT = "train.catallaxy.eth";
const COIN = "2147483944";
const layout = layoutFor({ parent: PARENT, hederaNetwork: "testnet" });
const queuePath = (): string => join(mkdtempSync(join(tmpdir(), "catallaxy-ens-")), "ens-queue.json");
const noPause = async (): Promise<void> => {};

const mind = (serial: number, overrides: Partial<MindRecord> = {}): MindRecord => ({
  id: `m${String(serial).padStart(2, "0")}`,
  account: `0.0.${5000 + serial}`,
  serial,
  role: serial % 2 === 0 ? "depth" : "powers",
  status: "alive",
  bid: null,
  generation: 0,
  parent: null,
  method: "seed",
  genomeHash: sha256Hex(`genome ${serial}`),
  ...overrides,
});

function setup(client = new FakeEnsClient(PARENT), path = queuePath()) {
  const registry = new EnsRegistry({ client, layout, queuePath: path, log: silentLogger, queue: { sleep: noPause } });
  return { client, registry, path };
}

const text = (client: FakeEnsClient, name: string, key: string): string | undefined => client.names.get(name)?.texts.get(key);

describe("the ENS registry", () => {
  it("registers a name at birth, updates only what changed, and marks a death without removing the name", async () => {
    const { client, registry } = setup();
    const name = `m01.${PARENT}`;

    await registry.put(mind(1));
    await registry.queue.idle();
    expect(client.labels).toEqual(["m01"]);
    expect(client.transactions).toBe(2); // register + one multicall of records
    expect(text(client, name, "eth.catallaxy.status")).toBe("alive");
    expect(client.names.get(name)?.coins.get(COIN)).toBe("0x0000000000000000000000000000000000001389");

    await registry.put(mind(1, { bid: 12_000_000 }));
    await registry.queue.idle();
    expect(client.transactions).toBe(3);
    expect(text(client, name, "eth.catallaxy.bid")).toBe("12000000");

    await registry.put(mind(1, { bid: 12_000_000 }));
    await registry.queue.idle();
    expect(client.transactions).toBe(3); // nothing changed, nothing sent

    await registry.put(mind(1, { bid: 12_000_000, status: "bankrupt" }));
    await registry.queue.idle();
    expect(client.transactions).toBe(4);
    expect(client.labels).toEqual(["m01"]);
    expect(text(client, name, "eth.catallaxy.status")).toBe("bankrupt");
    expect(text(client, name, "eth.catallaxy.account")).toBe("hedera:testnet:0.0.5001");
    expect(client.names.get(name)?.coins.get(COIN)).toBe("0x");
  });

  it("returns from put before anything reaches the chain, and never throws while the chain is down", async () => {
    const { client, registry } = setup();
    client.failWrites(3);
    await expect(registry.put(mind(1))).resolves.toBeUndefined();
    expect(client.transactions).toBe(0);
    await registry.queue.idle();
    expect(client.transactions).toBe(2);
    expect(registry.queue.status()).toMatchObject({ pending: 0, failed: 0 });
  });

  it("finishes a birth whose records failed after the name was registered, without registering twice", async () => {
    const client = new FakeEnsClient(PARENT);
    await client.ensureSubname("m01"); // a crash after the registration
    const before = client.transactions;
    const { registry } = setup(client);
    await registry.put(mind(1));
    await registry.queue.idle();
    expect(client.labels).toEqual(["m01"]);
    expect(client.transactions).toBe(before + 1);
  });

  it("sends a run's writes after a restart", async () => {
    const client = new FakeEnsClient(PARENT);
    const path = queuePath();
    const first = new EnsRegistry({ client, layout, queuePath: path, log: silentLogger, queue: { autostart: false } });
    await first.put(mind(1));
    await first.put(mind(1, { status: "bankrupt" }));
    expect(client.transactions).toBe(0);

    const second = setup(client, path).registry;
    await second.queue.idle();
    expect(text(client, `m01.${PARENT}`, "eth.catallaxy.status")).toBe("bankrupt");
  });

  it("rebuilds the population from the chain alone", async () => {
    const { client, registry } = setup();
    const population = [
      mind(1, { bid: 11_000_000 }),
      mind(2, { status: "bankrupt", bid: 12_000_000 }),
      mind(3, { generation: 1, parent: "m02", method: "amend" }),
      mind(4, { generation: 2, parent: "m03", method: "mutate", bid: 10_000_000 }),
    ];
    for (const record of population) await registry.put(record);
    await registry.queue.idle();

    const restored = await readPopulation(client, layout);
    expect(restored.records).toEqual(population);
    expect(restored.skipped).toEqual([]);
  });

  it("reports names that are not minds instead of dropping them", async () => {
    const client = new FakeEnsClient(PARENT);
    await client.ensureSubname("m01");
    await client.writeRecords(`m01.${PARENT}`, encodeMind(mind(1), layout));
    await client.ensureSubname("half-born"); // registered, records never written
    const restored = await readPopulation(client, layout);
    expect(restored.records.map((record) => record.id)).toEqual(["m01"]);
    expect(restored.skipped).toEqual([{ name: `half-born.${PARENT}`, reason: expect.stringContaining("no Hedera testnet account") }]);
  });

  it("refuses a client and layout for different parents", () => {
    expect(() => setup(new FakeEnsClient("other.eth"))).toThrow("the client is for other.eth");
  });
});

describe("who a name is registered to", () => {
  it("registers a new name to the mind's own address, and leaves an existing name's owner alone", async () => {
    const client = new FakeEnsClient(PARENT);
    await syncMind(client, layout, mind(1));
    const own = (record: MindRecord) => `0x${record.serial.toString(16).padStart(40, "0")}` as const;
    await syncMind(client, layout, mind(2), own);
    await syncMind(client, layout, mind(1, { status: "bankrupt" }), own);
    expect(Object.fromEntries(client.owners)).toEqual({ m01: "writer", m02: "0x0000000000000000000000000000000000000002" });
    expect(text(client, `m01.${PARENT}`, "eth.catallaxy.status")).toBe("bankrupt");
  });

  it("passes the owner from the registry's queue", async () => {
    const client = new FakeEnsClient(PARENT);
    const registry = new EnsRegistry({ client, layout, queuePath: queuePath(), log: silentLogger, queue: { sleep: noPause }, ownerOf: () => "0x00000000000000000000000000000000000000aa" });
    await registry.put(mind(3));
    await registry.queue.idle();
    expect(client.owners.get("m03")).toBe("0x00000000000000000000000000000000000000aa");
  });
});

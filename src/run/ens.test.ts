import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { readDeployment } from "../chain/deployment";
import type { MindRecord } from "../engine/ports";
import { BothRegistry } from "../registry/both";
import { readEnsDeployment } from "../registry/ens/deployment";
import { FakeEnsClient } from "../registry/ens/fake-client";
import { EnsRegistry } from "../registry/ens/registry";
import { FileRegistry } from "../registry/file";
import { openRunEns } from "./ens";
import { silentLogger } from "./log";
import { say } from "./report";

vi.mock("./report", () => ({ say: vi.fn() }));
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });

const mind: MindRecord = {
  id: "m01", serial: 1, account: "0.0.502", role: "powers", status: "alive", generation: 0,
  bid: 1000, method: "seed", parent: null, genomeHash: "a".repeat(64),
};

/** A mirror node holding one page of the lineage topic. */
function mirrorWith(bodies: readonly object[]) {
  const encode = (body: object): string => Buffer.from(JSON.stringify(body), "utf8").toString("base64");
  return async () => ({
    messages: bodies.map((body, index) => ({ sequence_number: index + 1, consensus_timestamp: `${index + 1}.0`, message: encode(body) })),
    links: { next: null },
  });
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ens-run-"));
  const file = new FileRegistry(join(dir, "registry.json"));
  const client = new FakeEnsClient("pilot.base.eth");
  const address = "0x0000000000000000000000000000000000000001" as const;
  const setup = vi.fn(async (parent: string) => ({ parent, resolver: address, registry: address, fromBlock: 9n }));
  const clients = () => ({ client: () => client, setup });
  const env = { ENS_PARENT_NAME: "base.eth", ENS_WRITER_KEY: "unused", SEPOLIA_RPC_URL: "unused" };
  const options = { file, env, log: silentLogger, runName: "pilot", dir, network: "testnet" as const };
  const path = join(dir, "deployments.json");
  return { client, setup, path, file, dir, open: () => openRunEns(options, clients, path) };
}

it("saves a parent deployment once and uses the Hedera deployment in its records", async () => {
  const f = fixture();
  const first = await f.open();
  await first.registry.put(mind);
  await first.close();
  expect(f.setup).toHaveBeenCalledWith(f.client.parent);
  expect(readEnsDeployment(f.client.parent, f.path)?.fromBlock).toBe(9n);
  const one = "0x0000000000000000000000000000000000000001";
  expect(JSON.parse(readFileSync(join(f.dir, "ens.json"), "utf8"))).toEqual({ chain: "sepolia", parent: "pilot.base.eth", registry: one, resolver: one });
  const texts = f.client.names.get("m01.pilot.base.eth")?.texts;
  expect(texts?.get("eth.base.account")).toBe("hedera:testnet:0.0.502");
  expect(texts?.get("agent-context")).toContain(`testnet topic ${readDeployment("testnet").topics.lineage}`);
  expect(say).toHaveBeenLastCalledWith("ENS: 1 records written, 0 queued for the next start, 0 failed.");
  const second = await f.open();
  await second.registry.put(mind);
  await second.close();
  expect(f.setup).toHaveBeenCalledTimes(1);
  expect(say).toHaveBeenLastCalledWith("ENS: 0 records written, 0 queued for the next start, 0 failed.");
});

it("warns on rejected ENS puts after saving the file, with a reason that holds no URL or request", async () => {
  const { file, dir } = fixture();
  const log = { ...silentLogger, warn: vi.fn() };
  let savedAtEnsPut: MindRecord | undefined;
  const ens = { put: vi.fn(async () => {
    savedAtEnsPut = new FileRegistry(join(dir, "registry.json")).get(mind.id);
    throw new Error("the queue is closed; see https://rpc.invalid/sensitive\nRequest body: sensitive");
  }) };
  const both = new BothRegistry(file, ens, log);
  await both.put(mind);
  expect(savedAtEnsPut).toEqual(mind);
  expect(both.rejected).toBe(1);
  expect(ens.put).toHaveBeenCalledOnce();
  expect(log.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), { mind: mind.id, reason: "the queue is closed; see <url>" });
  expect(JSON.stringify(log.warn.mock.calls)).not.toContain("sensitive");
  vi.spyOn(file, "put").mockRejectedValue(new Error("file is read-only"));
  await expect(both.put(mind)).rejects.toThrow("file is read-only");
  expect(ens.put).toHaveBeenCalledOnce();
});

it("includes a rejected put in the exit count even though it never reached the queue", async () => {
  const f = fixture();
  vi.spyOn(EnsRegistry.prototype, "put").mockRejectedValue(new Error("signer error"));
  const run = await f.open();
  await run.registry.put(mind);
  await run.close();
  expect(say).toHaveBeenCalledExactlyOnceWith("ENS: 0 records written, 0 queued for the next start, 1 failed.");
});

it("stops at 120 seconds and a restart owns the pending head even after a late rejection", async () => {
  vi.useFakeTimers();
  const f = fixture();
  let rejectSend!: (error: Error) => void;
  const stuck = new Promise<null>((_, reject) => { rejectSend = reject; });
  vi.spyOn(f.client, "ensureSubname").mockReturnValueOnce(stuck);
  const first = await f.open();
  await first.registry.put(mind);
  await first.registry.put({ ...mind, status: "bankrupt" });
  const closing = first.close();
  await vi.advanceTimersByTimeAsync(119_999);
  expect(say).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await closing;
  expect(say).toHaveBeenCalledExactlyOnceWith("ENS: 0 records written, 2 queued for the next start, 0 failed.");
  const persisted = () => JSON.parse(readFileSync(join(f.dir, "ens-queue.json"), "utf8"));
  expect(persisted().pending).toHaveLength(2);
  const second = await f.open();
  await second.close();
  expect(say).toHaveBeenLastCalledWith("ENS: 2 records written, 0 queued for the next start, 0 failed.");
  rejectSend(new Error("old worker"));
  await vi.advanceTimersByTimeAsync(0);
  expect(persisted()).toMatchObject({ pending: [], failed: [] });
  expect(f.client.names.get("m01.pilot.base.eth")?.texts.get("eth.base.status")).toBe("bankrupt");
});

it("reports exhausted writes, and gives the reason a setup failed without its URL or request", async () => {
  vi.useFakeTimers();
  const f = fixture();
  f.setup.mockRejectedValueOnce(new Error("base.eth is not registered. Register it first (https://rpc.invalid/sensitive)\nRequest body: private"));
  const refused = await f.open().then(() => null, (error: unknown) => (error instanceof Error ? error.message : ""));
  expect(refused).toMatch(/^ENS setup for [a-z0-9-]+\.base\.eth failed: base\.eth is not registered\. Register it first \(<url>$/);
  expect(refused).not.toMatch(/sensitive|private/);
  const run = await f.open();
  f.client.failWrites(8);
  await run.registry.put(mind);
  await vi.advanceTimersByTimeAsync(125_000);
  await run.close();
  expect(say).toHaveBeenCalledExactlyOnceWith("ENS: 0 records written, 0 queued for the next start, 1 failed.");
});

it("checks ENS against the lineage topic at a restart and queues the topic's version of each differing name", async () => {
  const f = fixture();
  const first = await f.open();
  await first.registry.put(mind);
  await first.close();
  // The topic says m01 died and m02 was born, but the earlier start never got either to ENS.
  const born = (id: string, account: string) => ({ v: 1, t: "birth", run: "pilot", id, a: account, n: Number(id.slice(1)), r: "powers", g: 0, by: null, how: "seed", why: "seed", j: null, h: "a".repeat(64) });
  const lineage = [born("m01", "0.0.502"), { v: 1, t: "death", run: "pilot", id: "m01", why: "job", j: "t01" }, born("m02", "0.0.503"), { ...born("x9", "0.0.1"), run: "another-run" }];
  const options = { file: f.file, env: { ENS_PARENT_NAME: "base.eth", ENS_WRITER_KEY: "unused", SEPOLIA_RPC_URL: "unused" }, log: silentLogger, runName: "pilot", dir: f.dir, network: "testnet" as const };
  const clients = () => ({ client: () => f.client, setup: f.setup });
  const restarted = await openRunEns({ ...options, resumed: true, mirror: mirrorWith(lineage) }, clients, f.path);
  expect(say).toHaveBeenCalledWith("ENS: 2 names queued for repair from the lineage topic.");
  await restarted.close();
  expect(f.client.names.get("m01.pilot.base.eth")?.texts.get("eth.base.status")).toBe("bankrupt");
  expect(f.client.names.get("m02.pilot.base.eth")?.texts.get("eth.base.account")).toBe("hedera:testnet:0.0.503");
  // The file is the run's own record and is left as it was.
  expect(f.file.get("m01")?.status).toBe("alive");
  expect(f.file.get("m02")).toBeUndefined();
});

it("goes on with a warning when the restart check cannot read the topic", async () => {
  const f = fixture();
  const warn = vi.spyOn(silentLogger, "warn");
  const options = { file: f.file, env: { ENS_PARENT_NAME: "base.eth", ENS_WRITER_KEY: "unused", SEPOLIA_RPC_URL: "unused" }, log: silentLogger, runName: "pilot", dir: f.dir, network: "testnet" as const };
  const failing = async () => { throw new Error("mirror down at https://user:secret@mirror.invalid"); };
  const restarted = await openRunEns({ ...options, resumed: true, mirror: failing }, () => ({ client: () => f.client, setup: f.setup }), f.path);
  await restarted.close();
  expect(warn).toHaveBeenCalledWith("ens: the restart check against the lineage topic did not run", { reason: expect.not.stringContaining("secret") });
});

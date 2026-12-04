import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { MindRecord } from "../engine/ports";
import { writeEnsDeployment } from "../registry/ens/deployment";
import { FakeEnsClient } from "../registry/ens/fake-client";
import { encodeMind, layoutFor } from "../registry/ens/records";
import { comparePopulation, ensCheck } from "./ens-check";
import { ensReadEnvSchema, parseEnv } from "./env";
import { say } from "./report";

const root = process.cwd();
const mind: MindRecord = {
  id: "m01", role: "depth", status: "alive", serial: 1, account: "0.0.8",
  generation: 0, parent: null, genomeHash: "a".repeat(64), bid: null, method: "seed",
};
const parent = "pilot.base.eth";
const fake = new FakeEnsClient(parent);
const net = { SEPOLIA_RPC_URL: "https://rpc.invalid/sensitive", ENS_PARENT_NAME: "base.eth" };
vi.mock("./env", async (original) => ({
  ...await original<typeof import("./env")>(), loadEnv: () => parseEnv(ensReadEnvSchema, net),
}));
vi.mock("../registry/ens/viem-client", () => ({
  ViemEnsClient: class {
    constructor(options: object) {
      expect(options).not.toHaveProperty("walletClient");
      return fake;
    }
  },
}));
vi.mock("./report", () => ({ say: vi.fn() }));
afterEach(() => { process.chdir(root); vi.restoreAllMocks(); vi.clearAllMocks(); });

it("compares every displayed field and flags names absent on either side", () => {
  const compare = (file: MindRecord[], records: MindRecord[]) => comparePopulation(file, { records, skipped: [] });
  expect(compare([mind], [mind])).toMatchObject({ agrees: true, lines: expect.arrayContaining([
    "m01 (agrees)\tdepth (agrees)\talive (agrees)\t0.0.8 (agrees)",
  ]) });
  for (const result of [compare([mind], []), compare([], [mind])]) {
    expect(result.agrees).toBe(false);
    expect(result.lines[1]).toMatch(/m01 \(missing from (ENS|file)\)/);
  }
});

it.each([{ status: "bankrupt" }, { account: "0.0.9" }, { role: "powers" }, { bid: 100 }] as const)(
  "identifies the differing field %o", (change) => {
    const result = comparePopulation([mind], { records: [{ ...mind, ...change }], skipped: [] });
    expect(result.agrees).toBe(false);
    expect(result.lines[1]).toMatch(/differs|different fields/);
    expect(result.lines[1]).toContain("bid" in change ? "bid" : String(Object.values(change)[0]));
  },
);

it("reports a skipped name and reason before the failing result", () => {
  const result = comparePopulation([], { records: [], skipped: [{ name: "partial.base.eth", reason: "missing account" }] });
  expect(result.agrees).toBe(false);
  expect(result.lines.slice(-2)).toEqual(["Skipped partial.base.eth: missing account", expect.stringMatching(/failed.*1 skipped/)]);
});

it("runs the read-only check without a writer and returns a failing exit code for drift", async () => {
  process.chdir(mkdtempSync(join(tmpdir(), "ens-check-")));
  const args = ["--run", "pilot"];
  await expect(ensCheck(["--run", "../bad"])).rejects.toThrow("--run");
  await expect(ensCheck(args)).rejects.toThrow("No saved ENS deployment");
  const address = "0x0000000000000000000000000000000000000001";
  writeEnsDeployment({ parent, resolver: address, registry: address, fromBlock: 1n });
  mkdirSync("deployments", { recursive: true });
  writeFileSync("deployments/testnet.json", JSON.stringify({ network: "testnet", topics: { lineage: "0.0.123" } }));
  mkdirSync("runs/pilot", { recursive: true });
  const path = "runs/pilot/registry.json";
  writeFileSync(path, JSON.stringify([mind]));
  const layout = layoutFor({ parent, hederaNetwork: "testnet" });
  await fake.ensureSubname(mind.id);
  await fake.writeRecords(`m01.${parent}`, encodeMind(mind, layout));
  const transactions = fake.transactions;
  expect(await ensCheck(args)).toBe(0);
  writeFileSync(path, "[]");
  expect(await ensCheck(args)).toBe(1);
  expect(say).toHaveBeenLastCalledWith(expect.stringContaining("1 differing or missing"));
  expect(fake.transactions).toBe(transactions);
  vi.spyOn(fake, "listLabels").mockRejectedValue(new Error(net.SEPOLIA_RPC_URL));
  await expect(ensCheck(args)).rejects.toThrow(/^Cannot read the ENS population of pilot\.base\.eth: <url>$/);
  writeFileSync(path, '[{"invalid":"private"}]');
  await expect(ensCheck(args)).rejects.toThrow(/^Cannot read a valid population from runs\/pilot\/registry.json$/);
});

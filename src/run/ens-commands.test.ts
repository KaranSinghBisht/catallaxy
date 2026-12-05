import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FakeChain } from "../chain/fake";
import { evmAddressOf, mindKey } from "../chain/keys";
import { connectChain } from "../chain/setup";
import { vetJob } from "../desk/testing";
import { hbar } from "../engine/money";
import { StopRun } from "../engine/ports";
import { FakeEnsClient } from "../registry/ens/fake-client";
import { ensureEnsSetup } from "../registry/ens/setup";
import { mindRecordSchema } from "../registry/mind-record";
import { parseEnv } from "./env";
import { ensureFloat } from "./float";
import { heldout } from "./heldout";
import { loadJobs } from "./jobs";
import { silentLogger } from "./log";
import { say } from "./report";
import { train } from "./train";

const root = process.cwd();
const ensEnv = { ENS_PARENT_NAME: "base.eth", ENS_WRITER_KEY: "ab".repeat(32), SEPOLIA_RPC_URL: "https://rpc.invalid/private" };
let source: Record<string, string>;
let chain: FakeChain;
let client: FakeEnsClient;
const closer = vi.fn();
vi.mock("./env", async (original) => ({
  ...await original<typeof import("./env")>(), loadEnv: (schema: z.ZodType) => parseEnv(schema, source),
}));
vi.mock("../chain/setup", () => ({
  connectChain: vi.fn(async () => ({ chain, house: { id: "0.0.1", client: { close: closer } } })),
  connectDesk: async () => ({ id: "0.0.2", client: { close: closer } }),
}));
vi.mock("../chain/mirror", () => ({ mirrorBalance: async () => hbar(200) }));
vi.mock("./float", () => ({ ensureFloat: vi.fn(async () => []) }));
vi.mock("./report", async (original) => ({
  ...await original<typeof import("./report")>(), say: vi.fn(), checkBalances: async () => ({ equal: true, rows: [] }),
}));
vi.mock("./log", async (original) => ({ ...await original<typeof import("./log")>(), createLogger: () => silentLogger }));
vi.mock("./jobs", () => ({ loadJobs: vi.fn() }));
vi.mock("../model/prompts", async (original) => {
  const prompts = await original<typeof import("../model/prompts")>();
  return { ...prompts, loadPrompts: (roles: string[]) => prompts.loadPrompts(roles, join(root, "prompts")) };
});
vi.mock("../registry/ens/setup", () => ({ ensureEnsSetup: vi.fn(async ({ parent }: { parent: string }) => ({
  deployment: { parent, registry: "0x0000000000000000000000000000000000000001", resolver: "0x0000000000000000000000000000000000000002", fromBlock: 2n },
})) }));
vi.mock("../registry/ens/viem-client", () => ({
  ViemEnsClient: class { constructor() { return client; } },
}));

beforeEach(() => {
  process.chdir(mkdtempSync(join(tmpdir(), "ens-commands-")));
  chain = new FakeChain(hbar(200));
  vi.spyOn(chain, "accountOf").mockImplementation((id) => `0.0.${Number(id.slice(1)) + 100}`);
  client = new FakeEnsClient("pilot.base.eth");
  source = { HEDERA_NETWORK: "testnet", HEDERA_OPERATOR_ID: "0.0.1", HEDERA_OPERATOR_KEY: "01".repeat(32), MIND_SEED: "02".repeat(32) };
  vi.mocked(loadJobs).mockReturnValue([]);
  mkdirSync("deployments");
  writeFileSync("deployments/testnet.json", JSON.stringify({ network: "testnet", topics: { lineage: "0.0.999" } }));
});
afterEach(() => { process.chdir(root); vi.restoreAllMocks(); vi.clearAllMocks(); });

describe.each([
  { name: "train", run: train, extra: ["--dry"] },
  { name: "heldout", run: heldout, extra: ["--label", "gen0"] },
])("$name ENS wiring", ({ run, extra }) => {
  const args = ["--run", "pilot", "--model", "scripted", ...extra];
  const registry = () => z.array(mindRecordSchema).parse(JSON.parse(readFileSync("runs/pilot/registry.json", "utf8")));

  it("uses just the dashboard file when the flag is absent, even with invalid ENS settings", async () => {
    Object.assign(source, { ...ensEnv, ENS_WRITER_KEY: "invalid" });
    await run(args);
    // Either command may found the economy, so each makes sure the house can pay for it first.
    expect(ensureFloat).toHaveBeenCalledWith(expect.anything(), expect.anything(), [], false);
    expect(registry().length).toBeGreaterThan(0);
    expect(ensureEnsSetup).not.toHaveBeenCalled();
    expect(client.transactions).toBe(0);
    expect(existsSync("runs/pilot/ens-queue.json")).toBe(false);
    expect(say).not.toHaveBeenCalledWith(expect.stringMatching(/^ENS:/));
  });

  it("names every missing setting before connecting to Hedera", async () => {
    await expect(run([...args, "--ens"])).rejects.toThrow(/SEPOLIA_RPC_URL: is not set[\s\S]*ENS_WRITER_KEY: is not set[\s\S]*ENS_PARENT_NAME: is not set/);
    Object.assign(source, ensEnv, { ENS_WRITER_KEY: "this-is-private" });
    await expect(run([...args, "--ens"])).rejects.toThrow(/^Check your .env file:\n  - ENS_WRITER_KEY: must be 64 hex characters \(a leading 0x is fine\)$/);
    expect(connectChain).not.toHaveBeenCalled();
  });

  it.each(["success", "stop", "error"])("flushes all founders and reports once on %s", async (outcome) => {
    Object.assign(source, ensEnv);
    if (outcome !== "success") {
      vi.mocked(loadJobs).mockReturnValue([vetJob()]);
      const publish = chain.publish.bind(chain);
      vi.spyOn(chain, "publish").mockImplementation(async (topic, message) => {
        if (message.t === "job") throw outcome === "stop" ? new StopRun("cap reached") : new Error("job error");
        await publish(topic, message);
      });
    }
    const result = run([...args, "--ens"]);
    if (outcome === "error") await expect(result).rejects.toThrow("job error");
    else await result;
    const minds = registry();
    expect(minds.length).toBeGreaterThan(0);
    expect(client.labels).toEqual(minds.map((m) => m.id));
    // Every name is registered to the mind's own address: the alias of the account its key controls.
    expect(minds.map((m) => client.owners.get(m.id))).toEqual(minds.map((m) => evmAddressOf(mindKey("02".repeat(32), m.serial, "pilot"))));
    expect(vi.mocked(say).mock.calls.filter(([line]) => line.startsWith("ENS:"))).toEqual([
      [`ENS: ${minds.length} records written, 0 queued for the next start, 0 failed.`],
    ]);
    expect(closer).toHaveBeenCalledTimes(2);
  });
});

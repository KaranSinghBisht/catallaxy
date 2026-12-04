import { afterEach, expect, it, vi } from "vitest";
import { fakeWorlds, vetJob } from "../desk/testing";
import { DEFAULT_MODEL_SETTINGS } from "../model/anthropic";
import { baseline } from "./baseline";
import { RunFiles } from "./files";
import { heldout } from "./heldout";
import { loadJobs } from "./jobs";

vi.mock("./assemble", () => ({
  recordedWorlds: () => fakeWorlds().worlds,
  assembleRun: async () => ({ meter: null, close: () => undefined }),
  openEconomy: async () => ({ state: { minds: [], jobsRun: 4 } }),
}));
vi.mock("./env", () => ({ hederaEnvSchema: {}, modelEnvSchema: {}, loadEnv: () => ({ ANTHROPIC_API_KEY: "test" }) }));
vi.mock("./jobs", () => ({ loadJobs: vi.fn() }));
vi.mock("./report", async (original) => ({ ...await original<typeof import("./report")>(), say: () => undefined }));

afterEach(() => vi.restoreAllMocks());

it.each(["scripted", "claude"])("records the economy and its %s model in the held-out summary", async (model) => {
  vi.mocked(loadJobs).mockReturnValue([]);
  const save = vi.spyOn(RunFiles.prototype, "saveSummary").mockImplementation(() => undefined);
  await heldout(["--run", "r", "--label", "gen0", "--model", model]);
  expect(save).toHaveBeenCalledWith("heldout-gen0", expect.objectContaining({
    agent: "economy", model: model === "claude" ? DEFAULT_MODEL_SETTINGS.model : "scripted",
  }));
});

it("writes scripted baseline jobs and their summary under separate names", async () => {
  const job = vetJob({}, { snapshot: { block: 1, timestamp: "1.000000001" } });
  vi.mocked(loadJobs).mockReturnValue([job]);
  const save = vi.spyOn(RunFiles.prototype, "saveSummary").mockImplementation(() => undefined);
  await baseline(["--run", "r", "--model", "scripted", "--repeat", "1"]);
  expect(save.mock.calls.map(([name]) => name)).toEqual([`baseline-scripted-r1/${job.id}`, "baseline-scripted"]);
  expect(save.mock.lastCall?.[1]).toMatchObject({ agent: "single", model: "scripted", label: "baseline" });
});

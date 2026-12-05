import { afterEach, describe, expect, it, vi } from "vitest";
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
vi.mock("./env", () => ({ engineEnvSchema: {}, hederaEnvSchema: {}, modelEnvSchema: {}, loadEnv: () => ({ ANTHROPIC_API_KEY: "test" }) }));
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

describe("held-out passes side by side", () => {
  const part = (pass: number, overrides: Record<string, unknown> = {}) => ({
    run: "r", label: "gen0", agent: "economy", model: "claude-haiku-5-5", jobs: 1, afterTrainingJobs: 0,
    spend: { calls: 10 * pass, inputTokens: 100, outputTokens: 20, nano: 1_000 * pass },
    passes: [{ repeat: pass, scores: [{ id: "h01", family: "A", scoreBp: 2_000 * pass, end: "memo" }] }],
    ...overrides,
  });
  const summaries = (parts: Record<string, unknown>) =>
    vi.spyOn(RunFiles.prototype, "loadSummary").mockImplementation((name: string) => parts[name] ?? null);

  it("plays only the pass it is given and writes that pass's own summary", async () => {
    vi.mocked(loadJobs).mockReturnValue([]);
    vi.spyOn(RunFiles.prototype, "loadState").mockReturnValue({} as never);
    const save = vi.spyOn(RunFiles.prototype, "saveSummary").mockImplementation(() => undefined);
    await heldout(["--run", "r", "--label", "gen0", "--repeat", "3", "--pass", "2", "--model", "scripted"]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("heldout-gen0-r2", expect.objectContaining({ passes: [{ repeat: 2, scores: [] }], afterTrainingJobs: 4 }));
  });

  it("refuses a later pass before pass 1 has founded the economy", async () => {
    vi.spyOn(RunFiles.prototype, "loadState").mockReturnValue(null);
    await expect(heldout(["--run", "r", "--label", "gen0", "--pass", "2", "--model", "scripted"])).rejects.toThrow(/pass 1 founds it/);
  });

  it.each([
    [["--pass", "4"], /from 1 to --repeat \(3\)/],
    [["--pass", "1", "--merge"], /give one of them/],
    [["--repeat", "0"], /from 1 to 9/],
  ])("refuses %j", async (extra, message) => {
    await expect(heldout(["--run", "r", "--label", "gen0", ...extra])).rejects.toThrow(message);
  });

  it("combines the passes into the label's summary, adding their spend", async () => {
    vi.mocked(loadJobs).mockReturnValue([vetJob({}, { snapshot: { block: 1, timestamp: "1.000000001" } })]);
    summaries({ "heldout-gen0-r1": part(1), "heldout-gen0-r2": part(2), "heldout-gen0-r3": part(3) });
    const save = vi.spyOn(RunFiles.prototype, "saveSummary").mockImplementation(() => undefined);
    await heldout(["--run", "r", "--label", "gen0", "--repeat", "3", "--merge"]);
    expect(save).toHaveBeenCalledWith("heldout-gen0", expect.objectContaining({
      agent: "economy", label: "gen0", completePasses: 3, afterTrainingJobs: 0,
      spend: { calls: 60, inputTokens: 300, outputTokens: 60, nano: 6_000 },
      lowestPass: 0.2, highestPass: 0.6,
    }));
    expect((save.mock.lastCall?.[1] as { meanOfPasses: number }).meanOfPasses).toBeCloseTo(0.4);
  });

  it.each([
    ["a pass is missing", { "heldout-gen0-r1": part(1), "heldout-gen0-r3": part(3) }, /no heldout-gen0-r2\.json/],
    ["a pass came after other training", { "heldout-gen0-r1": part(1), "heldout-gen0-r2": part(2, { afterTrainingJobs: 9 }), "heldout-gen0-r3": part(3) }, /training jobs played before them/],
    ["a file names another pass", { "heldout-gen0-r1": part(1), "heldout-gen0-r2": part(3), "heldout-gen0-r3": part(3) }, /another run, label or pass/],
  ])("refuses to combine when %s", async (_, parts, message) => {
    vi.mocked(loadJobs).mockReturnValue([vetJob({}, { snapshot: { block: 1, timestamp: "1.000000001" } })]);
    summaries(parts);
    const save = vi.spyOn(RunFiles.prototype, "saveSummary").mockImplementation(() => undefined);
    await expect(heldout(["--run", "r", "--label", "gen0", "--repeat", "3", "--merge"])).rejects.toThrow(message);
    expect(save).not.toHaveBeenCalled();
  });
});

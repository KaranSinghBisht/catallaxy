import { describe, expect, it } from "vitest";
import { fixtureRun } from "../fixtures/economy";
import { DataError, type Fetcher } from "./fetchJson";
import { loadIndex, loadRun } from "./loadRun";

/** A fetcher that serves a map of paths to JSON values, or 404. */
function serve(files: Record<string, unknown>, raw: Record<string, string> = {}): Fetcher {
  return async (url) => {
    const path = url.replace("/data/", "");
    if (path in raw) return new Response(raw[path], { status: 200 });
    const body = files[path];
    return body === undefined ? new Response("missing", { status: 404 }) : new Response(JSON.stringify(body), { status: 200 });
  };
}

const manifest = (files: string[]) => ({ format: 1, run: "r1", network: "testnet", files });

function published(): Record<string, unknown> {
  const [first, second] = fixtureRun.jobs;
  return {
    "r1/manifest.json": manifest(["state.json", "registry.json", "deployment.json", "train/002-t02.json", "train/001-t01.json", "summary-after-001.json", "summary-after-002.json", "heldout-gen0.json"]),
    "r1/state.json": fixtureRun.state,
    "r1/registry.json": fixtureRun.registry,
    "r1/deployment.json": fixtureRun.deployment,
    "r1/train/001-t01.json": first,
    "r1/train/002-t02.json": second,
    "r1/summary-after-001.json": { run: "r1", network: "testnet", model: "claude", jobsPlayed: 1, jobsRunInAll: 1, meanScore: 1, passed: 1, voided: 0, minds: 4, dead: 0 },
    "r1/summary-after-002.json": { run: "r1", network: "testnet", model: "scripted", jobsPlayed: 1, jobsRunInAll: 2, meanScore: 0.5, passed: 1, voided: 1, minds: 4, dead: 1 },
    "r1/heldout-gen0.json": { run: "r1", label: "gen0", afterTrainingJobs: 0, jobs: 3, completePasses: 3, meanOfPasses: 0.5, lowestPass: 0.4, highestPass: 0.6, passes: [] },
  };
}

const options = (fetcher: Fetcher) => ({ base: "/data", fetcher });

describe("loading a run", () => {
  it("reads every file the manifest lists, puts jobs in order and takes the newest summary", async () => {
    const run = await loadRun("r1", options(serve(published())));
    expect(run.jobs.map((job) => job.record.number)).toEqual([1, 2]);
    expect(run.summary?.model).toBe("scripted");
    expect(run.heldout).toHaveLength(1);
    expect(run.registry).toHaveLength(2);
    expect(run.deployment?.topics.steps).toBe("0.0.2");
    expect(run.problems).toEqual([]);
  });

  it("copes with a run that has no registry, deployment or summary", async () => {
    const files = { "r1/manifest.json": manifest(["state.json"]), "r1/state.json": fixtureRun.state };
    const run = await loadRun("r1", options(serve(files)));
    expect(run).toMatchObject({ registry: [], deployment: null, summary: null, jobs: [], heldout: [] });
  });

  it("reports a file that does not match its shape and still shows the rest", async () => {
    const files = { ...published(), "r1/train/002-t02.json": { job: { id: "t02" }, record: { jobId: "t02" } } };
    const run = await loadRun("r1", options(serve(files)));
    expect(run.jobs).toHaveLength(1);
    expect(run.problems).toHaveLength(1);
    expect(run.problems[0]).toMatch(/train\/002-t02\.json is not in the expected shape/);
  });

  it("fails when the manifest or the state is missing or unreadable", async () => {
    await expect(loadRun("r1", options(serve({})))).rejects.toThrow(/answered 404/);
    const noState = { "r1/manifest.json": manifest(["state.json"]) };
    await expect(loadRun("r1", options(serve(noState)))).rejects.toBeInstanceOf(DataError);
    const notJson = serve({ "r1/manifest.json": manifest(["state.json"]) }, { "r1/state.json": "<!doctype html>" });
    await expect(loadRun("r1", options(notJson))).rejects.toThrow(/did not return JSON/);
  });

  it("refuses a run name that is not a plain name", async () => {
    await expect(loadRun("../secret", options(serve({})))).rejects.toThrow(/not a run name/);
  });

  it("says when the network cannot be reached", async () => {
    const offline: Fetcher = async () => {
      throw new TypeError("offline");
    };
    await expect(loadIndex(options(offline))).rejects.toThrow(/could not be reached \(offline\)/);
  });
});

describe("loading the index", () => {
  it("returns the runs", async () => {
    const entry = { name: "r1", network: "testnet", model: null, jobsRun: 3, minds: 5, dead: 1, heldout: [] };
    expect(await loadIndex(options(serve({ "index.json": { format: 1, runs: [entry] } })))).toEqual([entry]);
  });

  it("rejects an index of another format", async () => {
    await expect(loadIndex(options(serve({ "index.json": { format: 2, runs: [] } })))).rejects.toThrow(/not in the expected shape/);
  });
});

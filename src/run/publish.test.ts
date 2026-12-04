import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { isPublished, publishRun, readIndex, type PublishOptions } from "./publish";

const scratch = (): string => mkdtempSync(join(tmpdir(), "catallaxy-publish-"));

function put(root: string, path: string, value: unknown): void {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, typeof value === "string" ? value : JSON.stringify(value));
}

const state = { minds: [{ id: "m01" }, { id: "m02" }], dead: [{ id: "m03" }], jobsRun: 4 };

function setup(files: Record<string, unknown>): PublishOptions {
  const root = scratch();
  for (const [path, value] of Object.entries(files)) put(root, path, value);
  put(root, "deployments/testnet.json", { network: "testnet", topics: { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" } });
  return { run: "r1", from: join(root, "runs"), out: join(root, "out"), deployments: join(root, "deployments"), network: "testnet" };
}

const withRuns = (files: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(files).map(([path, value]) => [`runs/r1/${path}`, value]));

describe("which files are published", () => {
  it("takes the files the dashboard reads and leaves the call log and restart notes", () => {
    for (const path of ["state.json", "registry.json", "summary-after-012.json", "heldout-gen0.json", "minds/m01.json", "train/001-t01.json", "heldout-gen0-r2/t1-exec.json"])
      expect(isPublished(path), path).toBe(true);
    for (const path of ["calls.jsonl", "unfinished.json", "state.retired.json", "../state.json", "train/a/b.json", ".env", "notes.txt"])
      expect(isPublished(path), path).toBe(false);
  });
});

describe("publishing a run", () => {
  const files = withRuns({
    "state.json": state,
    "registry.json": [],
    "summary-after-002.json": { run: "r1", network: "testnet", model: "claude" },
    "summary-after-004.json": { run: "r1", network: "testnet", model: "scripted" },
    "heldout-gen0.json": { label: "gen0" },
    "train/001-t01.json": { record: {} },
    "calls.jsonl": "{not json}\n",
  });

  it("copies the files, the deployment and a manifest, and adds the run to the index", () => {
    const options = setup(files);
    const result = publishRun(options);
    expect(result.copied).toBe(6);
    expect(result.skipped).toEqual(["calls.jsonl"]);
    expect(existsSync(join(options.out, "r1", "calls.jsonl"))).toBe(false);
    const manifest = JSON.parse(readFileSync(join(options.out, "r1", "manifest.json"), "utf8")) as { files: string[]; network: string };
    expect(manifest.network).toBe("testnet");
    expect(manifest.files).toContain("deployment.json");
    expect(manifest.files).toContain("train/001-t01.json");
    expect(readIndex(join(options.out, "index.json"))).toEqual([{ name: "r1", network: "testnet", model: "scripted", jobsRun: 4, minds: 2, dead: 1, heldout: ["gen0"] }]);
  });

  it("replaces a run's earlier files and entry, and keeps other runs", () => {
    const options = setup(files);
    publishRun({ ...options, run: "r1" });
    put(options.out, "r1/stale.json", {});
    put(options.out, "other/state.json", {});
    writeFileSync(join(options.out, "index.json"), JSON.stringify({ format: 1, runs: [{ name: "a-run", network: "testnet", model: null, jobsRun: 1, minds: 1, dead: 0, heldout: [] }, { name: "r1", network: "testnet", model: "claude", jobsRun: 1, minds: 1, dead: 0, heldout: [] }] }));
    publishRun(options);
    expect(existsSync(join(options.out, "r1", "stale.json"))).toBe(false);
    const runs = readIndex(join(options.out, "index.json"));
    expect(runs.map((run) => run.name)).toEqual(["a-run", "r1"]);
    expect(runs[1]?.jobsRun).toBe(4);
  });

  it("records no model while the run has no summary", () => {
    const options = setup(withRuns({ "state.json": state }));
    expect(publishRun(options).entry).toMatchObject({ model: null, network: "testnet", jobsRun: 4 });
  });

  it("refuses bad run names, missing runs, runs without state and files that are not JSON", () => {
    const options = setup(files);
    expect(() => publishRun({ ...options, run: "../x" })).toThrow(/lowercase/);
    expect(() => publishRun({ ...options, run: "nope" })).toThrow(/does not exist/);
    expect(() => publishRun(setup(withRuns({ "registry.json": [] })))).toThrow(/no state.json/);
    expect(() => publishRun(setup(withRuns({ "state.json": state, "train/001-t01.json": "{broken" })))).toThrow(/not valid JSON/);
  });

  it("publishes without a deployment file and says so", () => {
    const options = setup(withRuns({ "state.json": state }));
    expect(publishRun({ ...options, deployments: join(options.out, "none") }).deployment).toBe(false);
  });
});

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { isPublished, publishRun, readIndex, withoutAnswers, type PublishOptions } from "./publish";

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
    for (const path of ["state.json", "registry.json", "summary-after-012.json", "heldout-gen0.json", "baseline.json", "baseline-scripted.json", "baseline-r1/a.json", "baseline-scripted-r2/a.json", "minds/m01.json", "train/001-t01.json", "heldout-gen0-r2/t1-exec.json"])
      expect(isPublished(path), path).toBe(true);
    for (const path of ["calls.jsonl", "unfinished.json", "state.retired.json", "../state.json", "train/a/b.json", ".env", "notes.txt", "baseline-r1/a/b.json", "baseline-scripted.txt"])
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

  it("names the run's bid rule in the index and the manifest, from the replay of its founding message", () => {
    const replay = { format: 1, run: "r1", network: "testnet", configFrom: "founding message", bidScheme: "fixed", jobs: 4, trainingJobs: 4, mismatches: 0 };
    const options = setup({ ...files, "runs/r1/replay.json": replay });
    const result = publishRun(options);
    expect(result.entry.bidScheme).toBe("fixed");
    expect(result.skipped).toContain("replay.json");
    const manifest = JSON.parse(readFileSync(join(options.out, "r1", "manifest.json"), "utf8")) as { bidScheme?: string };
    expect(manifest.bidScheme).toBe("fixed");
    expect(readIndex(join(options.out, "index.json"))[0]?.bidScheme).toBe("fixed");
  });

  it("names no bid rule when the replay found no founding message, and refuses another run's replay", () => {
    const replay = { format: 1, run: "r1", network: "testnet", configFrom: "repo defaults", bidScheme: "max_plus_eps", jobs: 4, trainingJobs: 4, mismatches: 0 };
    expect(publishRun(setup({ ...files, "runs/r1/replay.json": replay })).entry.bidScheme).toBeUndefined();
    expect(() => publishRun(setup({ ...files, "runs/r1/replay.json": { ...replay, run: "r2" } }))).toThrow(/is the replay of run r2, not of r1/);
    expect(() => publishRun(setup({ ...files, "runs/r1/replay.json": { format: 1 } }))).toThrow(/is not a replay summary/);
  });

  it("says in the index where a run's minds are named on ENS", () => {
    const ens = { chain: "sepolia", parent: "r1.catallaxy.eth", registry: `0x${"1".repeat(40)}`, resolver: `0x${"2".repeat(40)}` };
    const options = setup({ ...files, "runs/r1/ens.json": ens });
    publishRun(options);
    expect(readIndex(join(options.out, "index.json"))[0]).toMatchObject({ name: "r1", ens: "r1.catallaxy.eth" });
    const deployment = JSON.parse(readFileSync(join(options.out, "r1", "deployment.json"), "utf8")) as { ens?: { parent: string } };
    expect(deployment.ens?.parent).toBe("r1.catallaxy.eth");
  });

  it("names the job folders a run was played on, when it was not played on the defaults", () => {
    const options = setup(files);
    publishRun({ ...options, jobs: ["jobs/sample-3/train", "jobs/sample-3/heldout"] });
    const manifest = JSON.parse(readFileSync(join(options.out, "r1", "manifest.json"), "utf8")) as { jobs?: string[] };
    expect(manifest.jobs).toEqual(["jobs/sample-3/train", "jobs/sample-3/heldout"]);
    publishRun(options);
    expect(JSON.parse(readFileSync(join(options.out, "r1", "manifest.json"), "utf8"))).not.toHaveProperty("jobs");
    for (const bad of ["../secrets", "jobs", "jobs/../x", "/jobs/train", "jobs/train; rm"]) {
      expect(() => publishRun({ ...options, jobs: [bad] })).toThrow(/is not a folder under jobs/);
    }
  });

  it.each([true, false])("publishes one baseline under held-out names (real baseline present: %s)", (real) => {
    const options = setup(withRuns({
      "state.json": state,
      "baseline-scripted.json": { model: "scripted" },
      "baseline-scripted-r1/job.json": { model: "scripted" },
      "baseline-r2/orphan.json": {},
      ...(real ? { "baseline.json": { model: "claude" }, "baseline-r1/job.json": { model: "claude" } } : {}),
    }));
    publishRun(options);
    const read = (name: string) => JSON.parse(readFileSync(join(options.out, "r1", name), "utf8"));
    const model = real ? "claude" : "scripted";
    expect(read("heldout-baseline.json")).toEqual({ model });
    expect(read("heldout-baseline-r1/job.json")).toEqual({ model });
    expect(read("manifest.json").files).toEqual([
      "deployment.json", "heldout-baseline-r1/job.json", ...(real ? ["heldout-baseline-r2/orphan.json"] : []), "heldout-baseline.json", "state.json",
    ]);
    expect(readIndex(join(options.out, "index.json"))[0]?.heldout).toEqual(["baseline"]);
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

  it.each(["trace", "deployment", "state", "index", "scripted label"])("preserves the published data after a bad %s", (bad) => {
    const options = setup(files);
    publishRun(options);
    const run = join(options.out, "r1");
    const source = join(options.from, "r1");
    put(source, "train/new.json", {});
    if (bad === "trace") put(source, "train/zzz.json", "{");
    if (bad === "state") put(source, "state.json", {});
    if (bad === "deployment") put(options.deployments, "testnet.json", { network: "testnet", topics: [] });
    if (bad === "index") put(options.out, "index.json", "{");
    if (bad === "scripted label") put(source, "baseline-scripted.json", { model: "claude" });
    const index = readFileSync(join(options.out, "index.json"), "utf8");
    const manifest = readFileSync(join(run, "manifest.json"), "utf8");
    expect(() => publishRun(options)).toThrow();
    expect(readFileSync(join(options.out, "index.json"), "utf8")).toBe(index);
    expect(readFileSync(join(run, "manifest.json"), "utf8")).toBe(manifest);
    expect(existsSync(join(run, "train/new.json"))).toBe(false);
    expect(existsSync(join(options.out, ".publishing"))).toBe(false);
  });

  it("publishes only the dashboard deployment fields", () => {
    const options = setup(files);
    const topics = { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" };
    const publicData = { network: "testnet", house: "0.0.4", desk: "0.0.5", topics };
    put(options.deployments, "testnet.json", { ...publicData, internal: "private", topics: { ...topics, internal: "private" } });
    publishRun(options);
    expect(JSON.parse(readFileSync(join(options.out, "r1/deployment.json"), "utf8"))).toEqual(publicData);
  });

  it("adds where a run played with --ens names its minds, and refuses a note it cannot read", () => {
    const ens = { chain: "sepolia", parent: "r1.catallaxy.eth", registry: `0x${"1".repeat(40)}`, resolver: `0x${"2".repeat(40)}` };
    const options = setup({ ...files, "runs/r1/ens.json": ens });
    publishRun(options);
    expect(JSON.parse(readFileSync(join(options.out, "r1/deployment.json"), "utf8")).ens).toEqual(ens);
    put(options.from, "r1/ens.json", { ...ens, parent: "Not A Name" });
    expect(() => publishRun(options)).toThrow(/ens\.json is not a readable ENS note/);
    expect(existsSync(join(options.out, ".publishing"))).toBe(false);
    put(options.from, "r1/ens.json", "{oops");
    expect(() => publishRun(options)).toThrow(/not a readable ENS note: not JSON/);
  });

  it("adds the ERC-8004 agents a run's minds were handed, and only those", () => {
    const done = { agentId: "301", owner: `0x${"a".repeat(40)}`, register: "r", uri: "u", transfer: "0.0.9@1.2", ensRecord: null };
    const halfway = { ...done, agentId: "302", transfer: null, owner: null };
    const identity = { registry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e", registrar: `0x${"b".repeat(40)}`, agents: { m1: done, m2: halfway } };
    const options = setup({ ...files, "runs/r1/identity.json": identity });
    publishRun(options);
    const published = JSON.parse(readFileSync(join(options.out, "r1/deployment.json"), "utf8")).identity;
    expect(published).toEqual({ registry: identity.registry, agents: { m1: { agentId: "301", owner: done.owner, transfer: "0.0.9@1.2", ensRecord: null } } });
    put(options.from, "r1/identity.json", "{oops");
    expect(() => publishRun(options)).toThrow(/not a readable identity file: not JSON/);
  });

  it("preserves partial topic IDs from a deployment still being set up", () => {
    const options = setup(files);
    const partial = { network: "testnet", topics: { jobs: "0.0.1" } };
    put(options.deployments, "testnet.json", partial);
    publishRun(options);
    expect(JSON.parse(readFileSync(join(options.out, "r1/deployment.json"), "utf8"))).toEqual(partial);
  });

  it("publishes without a deployment file and says so", () => {
    const options = setup(withRuns({ "state.json": state }));
    expect(publishRun({ ...options, deployments: join(options.out, "none") }).deployment).toBe(false);
  });

  it("drops the answer line from a held-out job's notes and keeps it for a training job", () => {
    const notes = ["decision right (reject)", "findings 2000/2000", "broken conditions: pause_key, low_liquidity"];
    const options = setup(withRuns({
      "state.json": state,
      "heldout-gen0-r1/h01.json": { job: { id: "h01" }, record: { end: "final_answer", verdict: { scoreBp: 9000, notes } } },
      "baseline-r1/h01.json": { brief: "b", end: "final_answer", verdict: { scoreBp: 9000, notes } },
      "baseline.json": { model: "claude" },
      "train/001-t01.json": { record: { verdict: { scoreBp: 9000, notes } } },
    }));
    publishRun(options);
    const read = (path: string): unknown => JSON.parse(readFileSync(join(options.out, "r1", path), "utf8"));
    const kept = notes.slice(0, 2);
    expect(read("heldout-gen0-r1/h01.json")).toEqual({ job: { id: "h01" }, record: { end: "final_answer", verdict: { scoreBp: 9000, notes: kept } } });
    expect(read("heldout-baseline-r1/h01.json")).toEqual({ brief: "b", end: "final_answer", verdict: { scoreBp: 9000, notes: kept } });
    expect(read("train/001-t01.json")).toEqual({ record: { verdict: { scoreBp: 9000, notes } } });
  });

  it("drops family E's number and family D's red flags from held-out notes too", () => {
    const options = setup(withRuns({
      "state.json": state,
      "heldout-gen0-r1/h04.json": { record: { verdict: { scoreBp: 10_000, notes: ["answer 2.00% off", "right answer: 1000 units; the desk said 980"] } } },
      "heldout-gen0-r1/h05.json": { record: { verdict: { scoreBp: 0, notes: ["wrong decision", "red flags: price_drop, so exit (price fell 41%)"] } } },
    }));
    publishRun(options);
    const notes = (path: string): unknown => JSON.parse(readFileSync(join(options.out, "r1", path), "utf8")).record.verdict.notes;
    expect(notes("heldout-gen0-r1/h04.json")).toEqual(["answer 2.00% off"]);
    expect(notes("heldout-gen0-r1/h05.json")).toEqual(["wrong decision"]);
  });

  it("refuses to publish over a staging folder left by another publish", () => {
    const options = setup(withRuns({ "state.json": state }));
    mkdirSync(join(options.out, ".publishing"), { recursive: true });
    expect(() => publishRun(options)).toThrow(/another publish is running/);
    expect(existsSync(join(options.out, ".publishing"))).toBe(true);
  });
});

describe("the minds' thoughts", () => {
  const wake = (job: string, step: number, mind: string, answer: boolean, thought?: string): string =>
    JSON.stringify({ kind: "wake", mind, job, step, ...(thought === undefined ? {} : { thought }), answer, inputTokens: 1_800, outputTokens: 64 });
  const record = (jobId: string, awake: string[], notes: string[] = []) =>
    ({ jobId, number: 0, mode: "test", end: "final_answer", steps: [{ step: 1, awake, winner: awake[0] }], evidence: [], verdict: { scoreBp: 9_000, notes } });
  const notes = ["decision right (reject)", "broken conditions: pause_key"];
  const run = (calls: readonly string[]): Record<string, unknown> => withRuns({
    "state.json": state,
    "train/001-t01.json": { job: { id: "t01" }, rule: { maxFeeBp: 137 }, record: record("t01", ["m01"]) },
    "heldout-gen0-r1/h01.json": { job: { id: "h01-gen0-r1" }, record: record("h01-gen0-r1", ["m02"], notes) },
    "baseline.json": { model: "claude" },
    "baseline-r1/h01.json": { brief: "b", steps: [], evidence: [], end: "final_answer", verdict: { scoreBp: 9_000, notes } },
    "calls.jsonl": `${calls.join("\n")}\n`,
  });
  const published = (options: PublishOptions, path: string): string => readFileSync(join(options.out, "r1", path), "utf8");
  const source = (options: PublishOptions, path: string): string => readFileSync(join(options.from, "r1", path), "utf8");

  it("are added to training and held-out job files, after a held-out job's answers are stripped", () => {
    const options = setup(run([
      wake("t01", 1, "m01", true, "The job needs the keys first."),
      wake("h01-gen0-r1", 1, "m02", true, "A quote is missing; depth gives it."),
      wake("h01-gen0-r1", 1, "m01", false, "My keys are not needed here."),
      JSON.stringify({ kind: "act", mind: "solo", job: "h01", step: 1, answer: {}, inputTokens: 1, outputTokens: 1 }),
    ]));
    expect(publishRun(options).thoughts).toEqual({ attached: 2, disagreeing: [], unreadable: 0 });
    expect(JSON.parse(published(options, "train/001-t01.json")).thoughts).toEqual({ "1": { m01: "The job needs the keys first." } });
    const heldout = JSON.parse(published(options, "heldout-gen0-r1/h01.json"));
    expect(heldout.thoughts).toEqual({ "1": { m01: "My keys are not needed here.", m02: "A quote is missing; depth gives it." } });
    expect(heldout.record.verdict.notes).toEqual(["decision right (reject)"]);
    expect(JSON.parse(published(options, "heldout-baseline-r1/h01.json"))).not.toHaveProperty("thoughts");
    expect(existsSync(join(options.out, "r1", "calls.jsonl"))).toBe(false);
  });

  it("leave a run whose log holds none published exactly as before", () => {
    const options = setup(run([wake("t01", 1, "m01", true), wake("h01-gen0-r1", 1, "m02", true), "{torn"]));
    expect(publishRun(options).thoughts).toEqual({ attached: 0, disagreeing: [], unreadable: 1 });
    // The sources are compact JSON: a training record is copied as it is, a held-out trace rewritten only to strip answers.
    expect(published(options, "train/001-t01.json")).toBe(source(options, "train/001-t01.json"));
    const stripped = withoutAnswers(JSON.parse(source(options, "heldout-gen0-r1/h01.json")));
    expect(published(options, "heldout-gen0-r1/h01.json")).toBe(`${JSON.stringify(stripped, null, 2)}\n`);
  });

  it("are left out of a job file whose wake-ups in the log are not its record's, and the file is named", () => {
    const options = setup(run([wake("t01", 1, "m01", true, "Keys first."), wake("t01", 1, "m03", true, "Holders first.")]));
    expect(publishRun(options).thoughts).toEqual({ attached: 0, disagreeing: ["train/001-t01.json"], unreadable: 0 });
    expect(published(options, "train/001-t01.json")).toBe(source(options, "train/001-t01.json"));
  });
});

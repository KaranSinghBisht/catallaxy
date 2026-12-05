import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { executionJob, vetJob } from "../desk/testing";
import type { EconomyState } from "../engine/economy";
import { testMind } from "../engine/testing";
import { RunFiles } from "./files";
import { loadJobs } from "./jobs";

const scratch = (): string => mkdtempSync(join(tmpdir(), "catallaxy-run-"));

describe("a run's files", () => {
  const state: EconomyState = {
    minds: [testMind(1, "powers", { genome: "Act when needed.", bid: 11_000_000 }), testMind(3, "reporter", { genome: "Close.", generation: 1, parent: "m02", method: "amend" })],
    dead: [testMind(2, "reporter", { genome: "Old." })],
    ledger: { house: 9_900_000_000, m01: 50_000_000, m03: 50_000_000 },
    jobsRun: 4,
    nextSerial: 4,
    initialRoles: ["powers", "reporter"],
  };

  it("replaces a file whole, leaving no temporary file, and reads a summary back", () => {
    const files = new RunFiles(scratch());
    expect(files.loadSummary("heldout-gen0-r2")).toBeNull();
    files.saveSummary("heldout-gen0-r2", { meanOfPasses: 0.1 });
    files.saveSummary("heldout-gen0-r2", { meanOfPasses: 0.4 });
    expect(files.loadSummary("heldout-gen0-r2")).toEqual({ meanOfPasses: 0.4 });
    expect(readdirSync(files.dir)).toEqual(["heldout-gen0-r2.json"]);
  });

  it("restores exactly the state it saved, and writes a card per mind", () => {
    const files = new RunFiles(scratch());
    expect(files.loadState()).toBeNull();
    files.saveState(state);
    expect(files.loadState()).toEqual(state);
    const card = JSON.parse(readFileSync(join(files.dir, "minds", "m02.json"), "utf8")) as { alive: boolean; genome: string };
    expect(card).toMatchObject({ alive: false, genome: "Old." });
  });

  it("notes a job as unfinished at a checkpoint, and forgets the note when the job is finished", () => {
    const files = new RunFiles(scratch());
    files.saveCheckpoint(state, "t05");
    expect(files.loadState()).toEqual(state);
    files.finishJob();
    expect(files.takeUnfinished()).toBeNull();
  });

  it("reports a job that was cut short once, and keeps the note on file", () => {
    const files = new RunFiles(scratch());
    files.saveCheckpoint(state, "t05");
    expect(files.takeUnfinished()).toBe("t05");
    expect(files.takeUnfinished()).toBeNull();
    expect(JSON.parse(readFileSync(join(files.dir, "cut-short-t05.json"), "utf8"))).toMatchObject({ job: "t05", jobsRun: 4 });
  });

  it("refuses a state file it cannot read", () => {
    const files = new RunFiles(scratch());
    writeFileSync(join(files.dir, "state.json"), '{"minds":"none"}');
    expect(() => files.loadState()).toThrow("not a readable run state");
  });
});

describe("job files", () => {
  const folder = (jobs: Record<string, unknown>): string => {
    const dir = join(scratch(), "jobs");
    mkdirSync(dir);
    for (const [name, job] of Object.entries(jobs)) writeFileSync(join(dir, name), JSON.stringify(job));
    return dir;
  };

  it("loads jobs in file-name order", () => {
    const dir = folder({ "002-b.json": executionJob(), "001-a.json": vetJob({ forbidKeys: ["wipe"] }), "notes.txt": "ignored" });
    expect(loadJobs(dir).map((job) => job.id)).toEqual(["job-a", "job-b"]);
  });

  it("names the file and the field when a job is malformed", () => {
    const dir = folder({ "001-a.json": { ...vetJob(), tradeHbar: -1 } });
    expect(() => loadJobs(dir)).toThrow(/001-a\.json is not a valid job: tradeHbar/);
  });

  it("refuses duplicate ids and an empty folder", () => {
    expect(() => loadJobs(folder({ "1.json": vetJob(), "2.json": vetJob() }))).toThrow("share an id");
    expect(() => loadJobs(folder({}))).toThrow("no job files");
  });
});

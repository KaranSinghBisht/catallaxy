import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readCallLog, withThoughts, type CallLog } from "./thoughts";

const scratch = (): string => mkdtempSync(join(tmpdir(), "catallaxy-thoughts-"));

/** A wake row as the model adapter writes it to calls.jsonl. */
function wake(job: string, step: number, mind: string, answer: boolean, thought?: string): object {
  return { kind: "wake", mind, job, step, ...(thought === undefined ? {} : { thought }), answer, inputTokens: 1_800, outputTokens: 64 };
}

function logOf(lines: readonly (object | string)[]): CallLog {
  const path = join(scratch(), "calls.jsonl");
  writeFileSync(path, lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n") + "\n");
  return readCallLog(path);
}

/** A job file as `train` saves it; each step lists the minds that were awake. */
function jobFile(jobId: string, awake: readonly (readonly string[])[], end = "final_answer") {
  const steps = awake.map((minds, index) => ({ step: index + 1, awake: minds, bids: {}, winner: minds[0] ?? "m01" }));
  return { job: { id: jobId, brief: "Buy 2 HBAR of 0.0.1 if it is sound." }, rule: { maxHolderPct: 37 }, salt: "ab", record: { jobId, number: 1, mode: "train", end, steps, evidence: [] } };
}

const thoughtsOf = (data: unknown): unknown => (data as { thoughts?: unknown }).thoughts;

describe("reading the call log", () => {
  it("keeps the wake rows by job id, skips other calls and counts what it cannot read", () => {
    const log = logOf([
      wake("t01", 1, "m01", true, "The job needs the keys first."),
      { kind: "act", mind: "m01", job: "t01", step: 1, answer: { token: "0.0.1" }, inputTokens: 1, outputTokens: 1 },
      { kind: "mutate", mind: "m02", job: null, step: null, answer: "A strategy.", inputTokens: 1, outputTokens: 1 },
      { kind: "act", mind: "solo", job: "h01", step: 1, answer: { role: "powers", input: {} }, inputTokens: 1, outputTokens: 1 },
      '{"kind":"wake","mind":"m03","job":"t0',
      { kind: "wake", mind: "m03", job: "t01", step: "two", answer: true },
      wake("h01-gen0-r1", 1, "m02", false, "Nothing for my tool yet."),
    ]);
    expect([...log.rows.keys()]).toEqual(["t01", "h01-gen0-r1"]);
    expect(log.rows.get("t01")).toHaveLength(1);
    expect(log.unreadable).toBe(2);
  });

  it("has nothing for a run without a log", () => {
    const log = readCallLog(join(scratch(), "calls.jsonl"));
    expect(log.rows.size).toBe(0);
    expect(log.unreadable).toBe(0);
  });
});

describe("a job file's thoughts", () => {
  it("adds step → mind → thought after the file's other fields, minds in order, without changing the file read", () => {
    const log = logOf([
      wake("t01", 1, "m03", false, "Holders can wait until the keys are known."),
      wake("t01", 1, "m01", true, "The job needs the keys first; powers gives them."),
      wake("t01", 1, "m02", false),
      wake("t01", 2, "m02", true, "Keys are in; a V1 quote is next, and depth gives it."),
      wake("t01", 2, "m01", false, "My keys are already in E1."),
    ]);
    const file = jobFile("t01", [["m01"], ["m02"]]);
    const result = withThoughts(file, log);
    expect(result).toMatchObject({ attached: true, disagrees: false });
    expect(Object.keys(result.data as object)).toEqual(["job", "rule", "salt", "record", "thoughts"]);
    expect(thoughtsOf(result.data)).toEqual({
      "1": { m01: "The job needs the keys first; powers gives them.", m03: "Holders can wait until the keys are known." },
      "2": { m01: "My keys are already in E1.", m02: "Keys are in; a V1 quote is next, and depth gives it." },
    });
    expect(Object.keys((thoughtsOf(result.data) as Record<string, object>)["1"] ?? {})).toEqual(["m01", "m03"]);
    expect(file).not.toHaveProperty("thoughts");
  });

  it("finds a held-out pass's thoughts by the job id it was played under", () => {
    const log = logOf([wake("h01-gen0-r1", 1, "m01", true, "Pass one."), wake("h01-gen0-r2", 1, "m01", true, "Pass two."), wake("h01-final-r2", 1, "m01", true, "Final.")]);
    expect(thoughtsOf(withThoughts(jobFile("h01-gen0-r2", [["m01"]]), log).data)).toEqual({ "1": { m01: "Pass two." } });
  });

  it("keeps the thoughts of the step where nobody woke", () => {
    const log = logOf([
      wake("t02", 1, "m01", true, "Keys first."),
      wake("t02", 2, "m01", false, "My part is done."),
      wake("t02", 2, "m05", false, "The memo needs a quote nobody has asked for."),
    ]);
    const result = withThoughts(jobFile("t02", [["m01"]], "nobody_awake"), log);
    expect(thoughtsOf(result.data)).toEqual({ "1": { m01: "Keys first." }, "2": { m01: "My part is done.", m05: "The memo needs a quote nobody has asked for." } });
  });

  it("takes the attempt the record shows when a void job was played again", () => {
    const log = logOf([
      wake("t03", 1, "m01", true, "First try, step one."),
      wake("t03", 2, "m02", true, "First try, step two."),
      wake("t03", 3, "m05", true, "First try, step three."),
      wake("t03", 1, "m01", true, "Second try, step one."),
      wake("t03", 2, "m05", true, "Second try, step two."),
    ]);
    const result = withThoughts(jobFile("t03", [["m01"], ["m05"]]), log);
    expect(thoughtsOf(result.data)).toEqual({ "1": { m01: "Second try, step one." }, "2": { m05: "Second try, step two." } });
  });

  it("drops the rows of an attempt a stop cut short during its first wake-ups", () => {
    const log = logOf([
      wake("t04", 1, "m01", true, "Before the stop."),
      wake("t04", 1, "m03", false, "Before the stop."),
      wake("t04", 1, "m02", false, "After the restart."),
      wake("t04", 1, "m03", false, "After the restart."),
      wake("t04", 1, "m01", true, "After the restart."),
    ]);
    const result = withThoughts(jobFile("t04", [["m01"]]), log);
    expect(thoughtsOf(result.data)).toEqual({ "1": { m01: "After the restart.", m02: "After the restart.", m03: "After the restart." } });
  });

  it("adds nothing, and says so, when the log's answers are not the record's", () => {
    const awakeDiffers = logOf([wake("t05", 1, "m01", true, "Keys first."), wake("t05", 1, "m02", true, "A quote first.")]);
    const askedAfterEnd = logOf([wake("t05", 1, "m01", true, "Keys first."), wake("t05", 2, "m01", true, "Again.")]);
    const file = jobFile("t05", [["m01"]]);
    for (const log of [awakeDiffers, askedAfterEnd]) {
      const result = withThoughts(file, log);
      expect(result).toMatchObject({ attached: false, disagrees: true });
      expect(result.data).toBe(file);
    }
  });

  it("leaves job files without thoughts, and files that are not job files, as they were", () => {
    const log = logOf([wake("t06", 1, "m01", true), wake("h01", 1, "m01", true, "Not a job file's id.")]);
    const plain = jobFile("t06", [["m01"]]);
    const baseline = { brief: "b", steps: [], evidence: [], end: "final_answer", verdict: { scoreBp: 0, notes: [] } };
    for (const data of [plain, jobFile("t07", [["m01"]]), baseline, null, [1, 2]]) {
      expect(withThoughts(data, log)).toEqual({ data, attached: false, disagrees: false });
    }
  });

  it("stores a thought from the log as one line of at most 200 characters", () => {
    const log = logOf([wake("t08", 1, "m01", true, `Keys\nfirst. ${"x".repeat(300)}`)]);
    const thought = (thoughtsOf(withThoughts(jobFile("t08", [["m01"]]), log).data) as Record<string, Record<string, string>>)["1"]?.m01 ?? "";
    expect(thought.startsWith("Keys first. xxx")).toBe(true);
    expect(thought).toHaveLength(200);
  });
});

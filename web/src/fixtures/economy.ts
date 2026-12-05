import type { RunData } from "../data/loadRun";
import type { Birth, JobFile, JobRecord, Mind, Step } from "../data/schemas";

/**
 * A small made-up run, for tests only: it has what the published sample runs lack (a void job, a
 * bankruptcy, births by both methods, a rent transfer). It is never shown in the app.
 */

const GENOME = "Act when your tool can add something the job still needs.";
const HOUSE = "house";

export function mind(serial: number, role: string, extra: Partial<Mind> = {}): Mind {
  return {
    id: `m${String(serial).padStart(2, "0")}`,
    serial,
    role,
    genome: GENOME,
    bid: null,
    generation: 0,
    parent: null,
    method: "seed",
    terminal: role === "reporter",
    ...extra,
  };
}

const powers = mind(1, "powers", { bid: 11_000_000 });
const depth = mind(2, "depth", { bid: 12_000_000 });
const swap = mind(3, "swap", { bid: 11_000_000 });
const reporter = mind(4, "reporter", { bid: 11_000_000 });
/** m03 goes bankrupt in job 2 and m05 is amended from it. */
const amended = mind(5, "swap", { generation: 1, parent: "m03", method: "amend", genome: "Never swap before the powers are known." });
const mutated = mind(6, "powers", { generation: 1, parent: "m01", method: "mutate", genome: `${GENOME} Check every key.` });

function step(n: number, winner: string, paidTo: string, bids: Record<string, number>, final = false): Step {
  return { step: n, awake: Object.keys(bids), bids, winner, paidTo, amount: bids[winner] ?? 0, actionHash: `hash-${n}`, final };
}

function evidence(n: number, mindId: string, role: string, output: string, final = false) {
  return { n, step: n, mind: mindId, role, input: { token: "0.0.1183558" }, output, ok: true, final };
}

function record(number: number, jobId: string, extra: Partial<JobRecord>): JobRecord {
  return {
    jobId,
    number,
    mode: "train",
    end: "final_answer",
    steps: [],
    evidence: [],
    finalAuthor: "m04",
    verdict: { scoreBp: 10_000, notes: ["decision right (approve)"] },
    signal: 100_000_000,
    void: false,
    replays: 0,
    settlement: [],
    rent: [],
    transactions: [],
    deaths: [],
    births: [],
    wealth: {},
    ...extra,
  };
}

const birth = (born: Mind, reason: string): Birth => ({ mind: born, reason });

const job1 = record(1, "t01", {
  steps: [step(1, "m01", HOUSE, { m01: 11_000_000 }), step(2, "m04", "m01", { m02: 12_000_000, m04: 13_000_000 }, true)],
  evidence: [evidence(1, "m01", "powers", '{"freeze_key":null}'), evidence(2, "m04", "reporter", '{"decision":"approve"}', true)],
  settlement: [[{ account: "m01", amount: 20_000_000 }, { account: "m04", amount: 59_000_000 }, { account: HOUSE, amount: -79_000_000 }]],
  transactions: ["0.0.11719025@1796348124.517458963"],
  wealth: { house: 9_000_000_000, m01: 70_000_000, m02: 50_000_000, m03: 50_000_000, m04: 109_000_000 },
});

/** m03 acts, loses and ends below zero: the job is void and m03 is buried; m05 is born from it. */
const job2 = record(2, "t02", {
  steps: [step(1, "m03", HOUSE, { m03: 11_000_000 }), step(2, "m04", "m03", { m04: 11_000_000 }, true)],
  evidence: [evidence(1, "m03", "swap", '{"tokens_out":"0"}'), evidence(2, "m04", "reporter", '{"decision":"reject"}', true)],
  verdict: { scoreBp: 0, notes: ["decision wrong"] },
  signal: -100_000_000,
  void: true,
  deaths: [{ mind: "m03", cause: "job" }],
  births: [birth(amended, "bankruptcy")],
  wealth: { house: 9_050_000_000, m01: 70_000_000, m02: 50_000_000, m04: 109_000_000, m05: 50_000_000 },
});

/** Rent after job 3, and a mutated child of the richest mind. */
const job3 = record(3, "t03", {
  steps: [step(1, "m01", HOUSE, { m01: 11_000_000 }), step(2, "m04", "m01", { m04: 11_000_000 }, true)],
  evidence: [evidence(1, "m01", "powers", "{}"), evidence(2, "m04", "reporter", "{}", true)],
  verdict: { scoreBp: 6_000, notes: ["findings 1000/2000"] },
  settlement: [[{ account: "m01", amount: 10_000_000 }, { account: HOUSE, amount: -10_000_000 }]],
  rent: [[{ account: "m01", amount: -20_000_000 }, { account: "m02", amount: -20_000_000 }, { account: HOUSE, amount: 40_000_000 }]],
  transactions: ["0.0.11719025@1796348200.000000001", "0.0.11719025@1796348201.000000002"],
  births: [birth(mutated, "periodic")],
  wealth: { house: 9_090_000_000, m01: 60_000_000, m02: 30_000_000, m04: 109_000_000, m05: 50_000_000, m06: 50_000_000 },
});

const file = (jobRecord: JobRecord, family: string): JobFile => ({
  job: { id: jobRecord.jobId, brief: `Brief for ${jobRecord.jobId}. Buy 1 HBAR of 0.0.1183558 only if nobody can freeze it.`, family },
  record: jobRecord,
});

export const fixtureRun: RunData = {
  name: "fixture",
  jobDirs: [],
  bidScheme: null,
  network: "testnet",
  deployment: { network: "testnet", topics: { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" } },
  state: {
    minds: [powers, depth, reporter, amended, mutated],
    dead: [swap],
    ledger: job3.wealth,
    jobsRun: 3,
    nextSerial: 7,
    initialRoles: ["powers", "depth", "swap", "reporter"],
  },
  registry: [
    { id: "m01", account: "0.0.5001", serial: 1, role: "powers", status: "alive", bid: 11_000_000, generation: 0, parent: null, method: "seed", genomeHash: "a" },
    { id: "m03", account: "0.0.5003", serial: 3, role: "swap", status: "bankrupt", bid: 11_000_000, generation: 0, parent: null, method: "seed", genomeHash: "b" },
  ],
  jobs: [file(job1, "A"), file(job2, "B"), file(job3, "A")],
  summary: null,
  heldout: [],
  problems: [],
};

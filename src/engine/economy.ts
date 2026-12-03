import type { EngineConfig } from "./config";
import { bankruptMinds } from "./credit";
import { runJob, type JobRun } from "./job";
import { applyDeltas, newLedger, openAccount } from "./ledger";
import {
  announceBirth,
  birthRound,
  removeBankrupts,
  type BirthRecord,
  type Cycle,
  type DeathRecord,
  type Population,
} from "./lifecycle";
import { recordOf, resultMessage } from "./messages";
import type { Evidence, Job, Ports, Verdict } from "./ports";
import { chargeRent, rentDue } from "./rent";
import { pathRewards, rewardSignal } from "./rewards";
import type { Rng } from "./rng";
import { netLegs, toTransfers, type Transfer } from "./settlement";
import { newbornId } from "./births";
import type { JobEnd, Ledger, Mind, MindId, StepRecord } from "./types";

/** The economy across jobs: play, score, pay, check credit, settle, charge rent, bury and bear. */

export interface EconomyState {
  readonly minds: readonly Mind[];
  readonly dead: readonly Mind[];
  readonly ledger: Ledger;
  /** Training jobs played so far. */
  readonly jobsRun: number;
  readonly nextSerial: number;
  readonly initialRoles: readonly string[];
}

export interface SeedMind {
  readonly role: string;
  readonly genome: string;
  readonly terminal: boolean;
  readonly bid?: number | null;
}

export interface JobRecord {
  readonly jobId: string;
  /** The training job's number from 1, or 0 for a test. */
  readonly number: number;
  readonly mode: "train" | "test";
  readonly end: JobEnd;
  readonly steps: readonly StepRecord[];
  readonly evidence: readonly Evidence[];
  readonly finalAuthor: MindId | null;
  readonly verdict: Verdict;
  /** Tinybars. */
  readonly signal: number;
  /** A bankruptcy voided the job: the survivors' wealth is as before it. */
  readonly void: boolean;
  /** How many times the job was replayed after a void attempt. */
  readonly replays: number;
  readonly settlement: readonly Transfer[];
  readonly rent: readonly Transfer[];
  readonly transactions: readonly string[];
  readonly deaths: readonly DeathRecord[];
  readonly births: readonly BirthRecord[];
  /** Every account's wealth after the job and everything that followed it. */
  readonly wealth: Ledger;
}

/** Creates the starting population. The chain's house account must already hold `houseFloat`. */
export async function foundEconomy(
  seeds: readonly SeedMind[],
  houseFloat: number,
  config: EngineConfig,
  ports: Ports,
): Promise<EconomyState> {
  let ledger = newLedger(houseFloat);
  const minds: Mind[] = [];
  for (const [index, seed] of seeds.entries()) {
    const serial = index + 1;
    const mind: Mind = {
      id: newbornId(serial),
      serial,
      role: seed.role,
      genome: seed.genome,
      bid: seed.bid ?? null,
      generation: 0,
      parent: null,
      method: "seed",
      terminal: seed.terminal,
    };
    await announceBirth(mind, "seed", null, config.initialWealth, ports);
    ledger = openAccount(ledger, mind.id, config.initialWealth);
    minds.push(mind);
  }
  const initialRoles = [...new Set(minds.map((mind) => mind.role))];
  return { minds, dead: [], ledger, jobsRun: 0, nextSerial: seeds.length + 1, initialRoles };
}

interface Attempt {
  readonly run: JobRun;
  readonly verdict: Verdict;
  readonly signal: number;
  /** After rewards; or as before the job when it is void. */
  readonly ledger: Ledger;
  readonly bankrupts: readonly Mind[];
  readonly isVoid: boolean;
  readonly settlement: readonly Transfer[];
  readonly transactions: readonly string[];
}

/** Plays the job once: steps, score, rewards, credit check, and the settlement if it stands. */
async function attemptJob(job: Job, pop: Population, ports: Ports, config: EngineConfig): Promise<Attempt> {
  const before = pop.ledger;
  const run = await runJob({ job, minds: pop.minds, ledger: before, config, ports, frozen: false });
  const verdict = await ports.checker.score(job, run.evidence);
  const rewards = pathRewards({
    path: run.steps.map((step) => step.winner),
    finalAuthor: run.finalAuthor,
    scoreBp: verdict.scoreBp,
    config,
  });
  const scored = applyDeltas(run.ledger, rewards.deltas);
  const bankrupts = bankruptMinds(scored, run.minds, config);
  const isVoid = bankrupts.length > 0 && config.rollback;
  const ledger = isVoid ? before : scored;
  const gone = new Set(bankrupts.map((mind) => mind.id));
  const survivors = run.minds.filter((mind) => !gone.has(mind.id)).map((mind) => mind.id);
  const settlement = toTransfers(netLegs(before, ledger, survivors));
  const transactions = settlement.length > 0 ? await ports.chain.settle(`job ${job.id}`, settlement) : [];
  return { run, verdict, signal: rewards.signal, ledger, bankrupts, isVoid, settlement, transactions };
}

/** A bid set during the job is public from now on. */
async function publishNewBids(before: readonly Mind[], after: readonly Mind[], ports: Ports): Promise<void> {
  const hadBid = new Map(before.map((mind) => [mind.id, mind.bid !== null]));
  for (const mind of after) {
    if (mind.bid !== null && hadBid.get(mind.id) === false) await ports.registry.put(recordOf(mind, "alive"));
  }
}

interface Tally {
  readonly births: BirthRecord[];
  readonly deaths: DeathRecord[];
  readonly dead: Mind[];
  readonly transactions: string[];
}

async function settleDeaths(
  pop: Population,
  bankrupts: readonly Mind[],
  cause: DeathRecord["cause"],
  cycle: Cycle,
  tally: Tally,
): Promise<Population> {
  const removed = await removeBankrupts(pop, bankrupts, cause, cycle);
  tally.dead.push(...bankrupts);
  tally.deaths.push(...bankrupts.map((mind) => ({ mind: mind.id, cause })));
  tally.births.push(...removed.births);
  return removed.pop;
}

type CycleBase = Omit<Cycle, "context">;

/** Plays the job, and replays it after a void attempt while `maxTrials` allows. */
async function playTrials(job: Job, start: Population, base: CycleBase, tally: Tally) {
  const { ports, config } = base;
  let pop = start;
  let replays = 0;
  for (;;) {
    const attempt = await attemptJob(job, pop, ports, config);
    const cycle: Cycle = { ...base, context: { job, evidence: attempt.run.evidence, verdict: attempt.verdict } };
    tally.transactions.push(...attempt.transactions);
    await publishNewBids(pop.minds, attempt.run.minds, ports);
    const played = { ...pop, minds: attempt.run.minds, ledger: attempt.ledger };
    pop = await settleDeaths(played, attempt.bankrupts, "job", cycle, tally);
    if (attempt.bankrupts.length === 0 || replays + 1 >= config.maxTrials) return { pop, attempt, replays, cycle };
    replays += 1;
  }
}

/** Charges rent if it is due. A mind that cannot pay is bankrupt and pays what it has when its account is swept. */
async function collectRent(pop: Population, jobNumber: number, cycle: Cycle, tally: Tally) {
  const { config, ports } = cycle;
  if (!rentDue(jobNumber, config)) return { pop, rent: [] as Transfer[] };
  const charged = chargeRent(pop.ledger, pop.minds, config);
  const bankrupts = bankruptMinds(charged, pop.minds, config);
  const gone = new Set(bankrupts.map((mind) => mind.id));
  const payers = pop.minds.filter((mind) => !gone.has(mind.id)).map((mind) => mind.id);
  const rent = toTransfers(netLegs(pop.ledger, charged, payers));
  if (rent.length > 0) tally.transactions.push(...(await ports.chain.settle(`rent after job ${jobNumber}`, rent)));
  return { pop: await settleDeaths({ ...pop, ledger: charged }, bankrupts, "rent", cycle, tally), rent };
}

/** One training job and everything that follows it. Returns the new state; the old one is untouched. */
export async function trainJob(
  state: EconomyState,
  job: Job,
  ports: Ports,
  config: EngineConfig,
  rng: Rng,
): Promise<{ state: EconomyState; record: JobRecord }> {
  const number = state.jobsRun + 1;
  const tally: Tally = { births: [], deaths: [], dead: [], transactions: [] };
  const base: CycleBase = { jobId: job.id, ports, config, rng, initialRoles: state.initialRoles };
  const start: Population = { minds: state.minds, ledger: state.ledger, nextSerial: state.nextSerial };

  const { pop: played, attempt, replays, cycle } = await playTrials(job, start, base, tally);
  const { pop: rented, rent } = await collectRent(played, number, cycle, tally);
  const { pop, births } = await birthRound(rented, tally.dead, number, cycle);
  tally.births.push(...births);

  const record: JobRecord = {
    jobId: job.id,
    number,
    mode: "train",
    end: attempt.run.end,
    steps: attempt.run.steps,
    evidence: attempt.run.evidence,
    finalAuthor: attempt.run.finalAuthor,
    verdict: attempt.verdict,
    signal: attempt.signal,
    void: attempt.isVoid,
    replays,
    settlement: attempt.settlement,
    rent,
    transactions: tally.transactions,
    deaths: tally.deaths,
    births: tally.births,
    wealth: pop.ledger,
  };
  await ports.chain.publish("jobs", resultMessage({ ...record, scoreBp: record.verdict.scoreBp }));
  const next: EconomyState = {
    ...state,
    minds: pop.minds,
    dead: [...state.dead, ...tally.dead],
    ledger: pop.ledger,
    jobsRun: number,
    nextSerial: pop.nextSerial,
  };
  return { state: next, record };
}

/** A test job: everything frozen. Minds act on their existing bids and no money moves. */
export async function testJob(state: EconomyState, job: Job, ports: Ports, config: EngineConfig): Promise<JobRecord> {
  const run = await runJob({ job, minds: state.minds, ledger: state.ledger, config, ports, frozen: true });
  const verdict = await ports.checker.score(job, run.evidence);
  const record: JobRecord = {
    jobId: job.id,
    number: 0,
    mode: "test",
    end: run.end,
    steps: run.steps,
    evidence: run.evidence,
    finalAuthor: run.finalAuthor,
    verdict,
    signal: rewardSignal(verdict.scoreBp, config),
    void: false,
    replays: 0,
    settlement: [],
    rent: [],
    transactions: [],
    deaths: [],
    births: [],
    wealth: state.ledger,
  };
  await ports.chain.publish("jobs", resultMessage({ ...record, scoreBp: verdict.scoreBp }));
  return record;
}

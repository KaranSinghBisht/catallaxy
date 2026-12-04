import type { EngineConfig } from "../engine/config";
import { bankruptMinds } from "../engine/credit";
import { applyDeltas } from "../engine/ledger";
import { chargeRent, rentDue } from "../engine/rent";
import { pathRewards } from "../engine/rewards";
import { netLegs, toTransfers, type Transfer } from "../engine/settlement";
import type { JobEnd, Ledger, Mind, MindId } from "../engine/types";
import type { JobBook } from "./findings";
import type { ReplayState } from "./founding";
import { birthRound, bury, LineageQueue, refill, type Cohort } from "./lineage";
import type { ResultMsg } from "./messages";
import type { JobPlan } from "./plan";
import { replaySteps, type PlayedSteps } from "./steps";

/** One job replayed in the order `trainJob` plays it: steps, score, credit check, settlement, deaths, rent, births. */

export interface JobRow {
  readonly jobId: string;
  /** The training job's number from 1, or 0 for a test. */
  readonly number: number;
  readonly mode: "train" | "test";
  readonly steps: number;
  /** Each step's published action hash, in order. */
  readonly hashes: readonly string[];
  readonly scoreBp: number;
  readonly end: JobEnd;
  /** As the replay finds it. */
  readonly void: boolean;
  readonly settlement: readonly Transfer[];
  readonly rent: readonly Transfer[];
  /** The transactions the result message names: the settlement's, then the rent's. */
  readonly tx: readonly string[];
  readonly deaths: readonly { readonly mind: MindId; readonly cause: "job" | "rent" }[];
  readonly births: readonly { readonly mind: MindId; readonly reason: string }[];
  /** Every account after the job and everything that followed it. */
  readonly ledger: Ledger;
  readonly minds: number;
}

interface Settled {
  readonly ledger: Ledger;
  readonly bankrupts: readonly Mind[];
  readonly isVoid: boolean;
  readonly settlement: readonly Transfer[];
}

/** As `attemptJob`: the published score's rewards, the credit check, and the settlement if the job stands. */
function settle(before: Ledger, played: PlayedSteps, result: ResultMsg, config: EngineConfig, book: JobBook): Settled {
  const rewards = pathRewards({ path: played.path, finalAuthor: played.finalAuthor, scoreBp: result.s, config });
  const scored = applyDeltas(played.ledger, rewards.deltas);
  const bankrupts = bankruptMinds(scored, played.minds, config);
  const isVoid = bankrupts.length > 0 && config.rollback;
  if (isVoid !== result.void) {
    const why = bankrupts.length > 0 ? ` (${bankrupts.map((mind) => mind.id).join(", ")} bankrupt)` : "";
    book.mismatch(`the result says the job is ${result.void ? "void" : "not void"}; the replay finds it ${isVoid ? "void" : "stands"}${why}`);
  }
  const ledger = isVoid ? before : scored;
  const gone = new Set(bankrupts.map((mind) => mind.id));
  const survivors = played.minds.filter((mind) => !gone.has(mind.id)).map((mind) => mind.id);
  return { ledger, bankrupts, isVoid, settlement: toTransfers(netLegs(before, ledger, survivors)) };
}

/** As `collectRent`: a mind that cannot pay is bankrupt and pays nothing; its account is swept. */
function collectRent(c: Cohort, jobNumber: number): Transfer[] {
  if (!rentDue(jobNumber, c.config)) return [];
  const charged = chargeRent(c.pop.ledger, c.pop.minds, c.config);
  const bankrupts = bankruptMinds(charged, c.pop.minds, c.config);
  const gone = new Set(bankrupts.map((mind) => mind.id));
  const payers = c.pop.minds.filter((mind) => !gone.has(mind.id)).map((mind) => mind.id);
  const rent = toTransfers(netLegs(c.pop.ledger, charged, payers));
  c.pop = { ...c.pop, ledger: charged };
  bury(c, bankrupts, "rent");
  refill(c, bankrupts);
  return rent;
}

function cohortOf(state: ReplayState, played: PlayedSteps, ledger: Ledger, plan: JobPlan, config: EngineConfig, book: JobBook): Cohort {
  const known = new Map<MindId, Mind>([...state.dead, ...played.minds].map((mind) => [mind.id, mind]));
  return {
    pop: { minds: played.minds, ledger, nextSerial: state.nextSerial },
    dead: [],
    known,
    accounts: new Map(state.accounts),
    births: [],
    deaths: [],
    config,
    initialRoles: state.initialRoles,
    queue: new LineageQueue(plan.lineage),
    book,
  };
}

function checkEnd(played: PlayedSteps, result: ResultMsg, book: JobBook): void {
  if (played.end !== result.e) book.mismatch(`the result says the job ended with ${result.e}; its steps end with ${played.end}`);
}

export function replayTrainJob(state: ReplayState, plan: JobPlan, config: EngineConfig, book: JobBook): { state: ReplayState; row: JobRow } {
  const { result } = plan;
  const played = replaySteps({ jobId: plan.jobId, mode: "train", steps: plan.steps, minds: state.minds, ledger: state.ledger, config, book });
  checkEnd(played, result, book);
  const settled = settle(state.ledger, played, result, config, book);
  const c = cohortOf(state, played, settled.ledger, plan, config, book);
  bury(c, settled.bankrupts, "job");
  refill(c, settled.bankrupts);
  const number = state.jobsRun + 1;
  const rent = collectRent(c, number);
  birthRound(c, number);
  for (const left of c.queue.rest()) book.mismatch(`lineage #${left.seq} (${left.t} of ${left.id}) is not explained by the replay`);
  const derived = settled.settlement.length + rent.length;
  if (result.tx.length !== derived) book.mismatch(`the result names ${result.tx.length} transactions; the replay derives ${derived} (${settled.settlement.length} settlement, ${rent.length} rent)`);
  const next: ReplayState = {
    minds: c.pop.minds,
    dead: [...state.dead, ...c.dead],
    ledger: c.pop.ledger,
    jobsRun: number,
    nextSerial: c.pop.nextSerial,
    initialRoles: state.initialRoles,
    accounts: c.accounts,
  };
  const row: JobRow = {
    jobId: plan.jobId, number, mode: "train", steps: plan.steps.length, hashes: plan.steps.map((step) => step.h), scoreBp: result.s, end: played.end, void: settled.isVoid,
    settlement: settled.settlement, rent, tx: result.tx, deaths: c.deaths, births: c.births, ledger: next.ledger, minds: next.minds.length,
  };
  return { state: next, row };
}

/** As `testJob`: everything frozen, no money moves, nobody is born or dies. */
export function replayTestJob(state: ReplayState, plan: JobPlan, config: EngineConfig, book: JobBook): JobRow {
  const { result } = plan;
  const played = replaySteps({ jobId: plan.jobId, mode: "test", steps: plan.steps, minds: state.minds, ledger: state.ledger, config, book });
  checkEnd(played, result, book);
  if (result.void) book.mismatch("a test job cannot be void");
  if (result.tx.length > 0) book.mismatch(`a test job moves no money, but its result names ${result.tx.length} transactions`);
  for (const message of plan.lineage) book.mismatch(`lineage #${message.seq}: a ${message.t} during a test job`);
  return {
    jobId: plan.jobId, number: 0, mode: "test", steps: plan.steps.length, hashes: plan.steps.map((step) => step.h), scoreBp: result.s, end: played.end, void: false,
    settlement: [], rent: [], tx: result.tx, deaths: [], births: [], ledger: state.ledger, minds: state.minds.length,
  };
}

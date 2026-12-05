import type { RunData } from "../../data/loadRun";
import type { Evidence, JobFile, Transfer } from "../../data/schemas";
import { mindInfos } from "./minds";
import { scheduleJob } from "./schedule";
import { summarize } from "./summarize";
import type { EvidenceView, JobTimeline, MemoView, MindId, Payout, Seconds, StepTimeline, Timeline } from "./types";

/**
 * Compiles a published run into the office's timeline. Every figure comes from the run's records; only the
 * timing is the replay's own (pace.ts). See ./types.ts for what each field means.
 */

/** A founder's wealth before the first job, when the records can't show it: the paper's 0.5 HBAR. */
export const FOUNDER_WEALTH = 50_000_000;

/**
 * From this step on nobody is asked: only terminal minds (reporters) bid. Every run so far used the paper's
 * settings, maxSteps 8 and terminalSteps 1 (src/engine/config.ts), and the published files don't carry them.
 */
export const FIRST_TERMINAL_STEP = 8;

function sumLegs(transfers: readonly Transfer[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const transfer of transfers) for (const leg of transfer) net.set(leg.account, (net.get(leg.account) ?? 0) + leg.amount);
  return net;
}

const minds = (net: ReadonlyMap<string, number>): Payout[] =>
  [...net].filter(([account, amount]) => account !== "house" && amount !== 0).map(([mind, amount]) => ({ mind, amount }));

function evidenceView(item: Evidence | undefined): EvidenceView | null {
  if (item === undefined) return null;
  const { text, transaction } = summarize(item.role, item.input, item.output, item.ok);
  return { mind: item.mind, role: item.role, ok: item.ok, summary: text, input: item.input, output: item.output, transaction };
}

function memoView(file: JobFile): MemoView | null {
  const final = file.record.evidence.find((item) => item.final && item.role === "reporter" && item.ok);
  if (final === undefined || typeof final.input !== "object" || final.input === null) return null;
  const input = final.input as Record<string, unknown>;
  const decision = typeof input["decision"] === "string" ? input["decision"] : "memo";
  return { author: final.mind, decision, text: typeof input["text"] === "string" ? input["text"] : "" };
}

/**
 * Which transfer carried each mind's leg: transfer i of the settlement, then of the rent, is transaction i.
 * When the counts differ the pairing is unknown, and no leg gets a transaction.
 */
function txOf(file: JobFile): { settle: Record<MindId, string>; rent: Record<MindId, string> } {
  const { settlement, rent, transactions } = file.record;
  if (transactions.length !== settlement.length + rent.length) return { settle: {}, rent: {} };
  const map = (transfers: readonly Transfer[], offset: number): Record<MindId, string> => {
    const out: Record<MindId, string> = {};
    transfers.forEach((transfer, position) => {
      const id = transactions[offset + position];
      if (id !== undefined) for (const leg of transfer) if (leg.account !== "house") out[leg.account] = id;
    });
    return out;
  };
  return { settle: map(settlement, 0), rent: map(rent, settlement.length) };
}

/** Who was alive when the job began: the founders, or everyone in the previous job's final wealth. */
function aliveAtStart(files: readonly JobFile[], index: number, founders: readonly MindId[]): MindId[] {
  const previous = files[index - 1];
  return previous === undefined ? [...founders] : Object.keys(previous.record.wealth).filter((account) => account !== "house");
}

function compileJob(file: JobFile, index: number, start: Seconds, alive: readonly MindId[]): JobTimeline {
  const { job, record } = file;
  const schedule = scheduleJob(start, {
    steps: record.steps.length,
    rent: record.rent.length > 0,
    lifecycle: record.deaths.length + record.births.length > 0,
  });
  const steps = record.steps.map((step, position): StepTimeline => ({
    step: step.step,
    asked: step.step >= FIRST_TERMINAL_STEP ? [] : [...alive],
    awake: [...step.awake],
    thoughts: file.thoughts?.[String(step.step)] ?? {},
    bids: { ...step.bids },
    winner: step.winner,
    paidTo: step.paidTo,
    amount: step.amount,
    evidence: evidenceView(record.evidence.find((item) => item.step === step.step)),
    final: step.final,
    // scheduleJob makes one entry per step, so this is always defined.
    phases: schedule.steps[position] ?? { wake: start, bid: start, act: start, end: start },
  }));
  return {
    index,
    id: job.id,
    family: job.family,
    brief: job.brief,
    steps,
    memo: memoView(file),
    scoreBp: record.verdict.scoreBp,
    void: record.void,
    endReason: record.end,
    checkerNotes: [...record.verdict.notes],
    payouts: minds(sumLegs(record.settlement)),
    rent: minds(sumLegs(record.rent)),
    deaths: record.deaths.map((death) => ({ mind: death.mind, cause: death.cause })),
    births: record.births.map((birth) => ({ mind: birth.mind.id, parent: birth.mind.parent, method: birth.mind.method, reason: birth.reason })),
    transactions: [...record.transactions],
    txOf: txOf(file),
    wealthAfter: Object.fromEntries(Object.entries(record.wealth).filter(([account]) => account !== "house")),
    phases: schedule.phases,
  };
}

/** Each founder's wealth before job 1: its wealth after job 1, less what job 1 paid it. */
function startingWealth(files: readonly JobFile[], founders: readonly MindId[]): Record<MindId, number> {
  const first = files[0]?.record;
  const net = first === undefined ? new Map<string, number>() : sumLegs([...first.settlement, ...first.rent]);
  return Object.fromEntries(founders.map((mind) => {
    const after = first?.wealth[mind];
    return [mind, after === undefined ? FOUNDER_WEALTH : after - (net.get(mind) ?? 0)];
  }));
}

export function compileTimeline(run: RunData): Timeline {
  const { minds: infos, desks } = mindInfos(run);
  const founders = infos.filter((mind) => mind.bornAfterJob === null).map((mind) => mind.id);
  const jobs: JobTimeline[] = [];
  let start = 0;
  run.jobs.forEach((file, index) => {
    const job = compileJob(file, index, start, aliveAtStart(run.jobs, index, founders));
    jobs.push(job);
    start = job.phases.end;
  });
  return {
    run: run.name,
    network: run.network,
    minds: infos,
    jobs,
    startingWealth: startingWealth(run.jobs, founders),
    desks,
    duration: start,
  };
}

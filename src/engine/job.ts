import { runAuction, withNewBids } from "./auction";
import type { EngineConfig } from "./config";
import { stepMessage } from "./messages";
import { payBid } from "./payments";
import { StopRun, type Evidence, type Job, type JobView, type Ports, type ToolResult } from "./ports";
import { sha256Hex } from "./rng";
import { HOUSE, type JobEnd, type Ledger, type Mind, type MindId, type StepRecord } from "./types";

/**
 * One job: up to `maxSteps` rounds of wake-up → auction → payment → one action.
 * Nothing here judges the work; scoring and rewards come afterwards (economy.ts).
 */

export const FAILED_ACTION_OUTPUT = "error: the action failed";

export type JobPorts = Pick<Ports, "model" | "tools" | "chain" | "log">;

export interface JobInput {
  readonly job: Job;
  readonly minds: readonly Mind[];
  readonly ledger: Ledger;
  readonly config: EngineConfig;
  readonly ports: JobPorts;
  /** Test mode: minds act on their existing bids, no bid is stored and no money moves. */
  readonly frozen: boolean;
}

export interface JobRun {
  readonly steps: readonly StepRecord[];
  readonly evidence: readonly Evidence[];
  readonly end: JobEnd;
  readonly finalAuthor: MindId | null;
  /** The minds, with any bids set during this job. */
  readonly minds: readonly Mind[];
  /** The ledger after the bids were paid, before any reward. */
  readonly ledger: Ledger;
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
}

/** Asks every mind in parallel. A failed wake-up call counts as "no". */
async function awakeMinds(minds: readonly Mind[], view: JobView, ports: JobPorts): Promise<Mind[]> {
  const answers = await Promise.all(
    minds.map(async (mind) => {
      try {
        return await ports.model.wake(mind, view);
      } catch (error) {
        if (error instanceof StopRun) throw error;
        ports.log.warn("wake-up failed; counted as no", { mind: mind.id, step: view.step, error: describe(error) });
        return false;
      }
    }),
  );
  return minds.filter((_, index) => answers[index] === true);
}

/** The winner's one action. A failure wastes the step: the mind has already paid for it. */
async function takeAction(
  mind: Mind,
  view: JobView,
  ports: JobPorts,
): Promise<{ input: unknown; result: ToolResult }> {
  let input: unknown = null;
  try {
    input = await ports.model.act(mind, view);
    return { input, result: await ports.tools.run(mind, input, view) };
  } catch (error) {
    if (error instanceof StopRun) throw error;
    ports.log.warn("action failed", { mind: mind.id, step: view.step, error: describe(error) });
    return { input, result: { output: FAILED_ACTION_OUTPUT, ok: false, final: false } };
  }
}

/** On the closing steps only terminal minds may bid. Exported for the replay. */
export function isTerminalStep(step: number, config: EngineConfig): boolean {
  return step > config.maxSteps - config.terminalSteps;
}

interface Progress {
  readonly minds: readonly Mind[];
  readonly ledger: Ledger;
  readonly previous: MindId | null;
  readonly evidence: readonly Evidence[];
}

/** One round. Returns `null` when nobody is eligible, which ends the job. */
async function playStep(
  step: number,
  at: Progress,
  input: JobInput,
): Promise<{ next: Progress; record: StepRecord } | null> {
  const { job, config, ports, frozen } = input;
  const view: JobView = { job, step, maxSteps: config.maxSteps, evidence: at.evidence };
  const eligible = isTerminalStep(step, config)
    ? at.minds.filter((mind) => mind.terminal)
    : await awakeMinds(at.minds, view, ports);
  const auction = runAuction({ jobId: job.id, step, eligible, config, frozen });
  if (auction === null) return null;
  const winner = eligible.find((mind) => mind.id === auction.winner);
  const amount = auction.bids[auction.winner];
  if (winner === undefined || amount === undefined) throw new Error("the auction returned an unknown winner");

  const paid = frozen
    ? { ledger: at.ledger, paidTo: at.previous ?? HOUSE }
    : payBid(at.ledger, winner.id, at.previous, amount);
  const minds = frozen ? at.minds : withNewBids(at.minds, auction.newBids);

  const { input: toolInput, result } = await takeAction(winner, view, ports);
  const record: StepRecord = {
    step,
    awake: eligible.map((mind) => mind.id),
    bids: auction.bids,
    winner: winner.id,
    paidTo: paid.paidTo,
    amount,
    actionHash: sha256Hex(JSON.stringify({ input: toolInput ?? null, output: result.output })),
    final: result.final,
  };
  const found: Evidence = {
    n: at.evidence.length + 1,
    step,
    mind: winner.id,
    role: winner.role,
    input: toolInput,
    ...result,
  };
  await ports.chain.publish("steps", stepMessage(job.id, frozen ? "test" : "train", record));
  return { next: { minds, ledger: paid.ledger, previous: winner.id, evidence: [...at.evidence, found] }, record };
}

export async function runJob(input: JobInput): Promise<JobRun> {
  let at: Progress = { minds: input.minds, ledger: input.ledger, previous: null, evidence: [] };
  const steps: StepRecord[] = [];
  let end: JobEnd = "step_limit";
  let finalAuthor: MindId | null = null;

  for (let step = 1; step <= input.config.maxSteps; step += 1) {
    const played = await playStep(step, at, input);
    if (played === null) {
      end = "nobody_awake";
      break;
    }
    at = played.next;
    steps.push(played.record);
    if (played.record.final) {
      end = "final_answer";
      finalAuthor = played.record.winner;
      break;
    }
  }
  return { steps, evidence: at.evidence, end, finalAuthor, minds: at.minds, ledger: at.ledger };
}

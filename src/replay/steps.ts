import { runAuction, withNewBids, type AuctionOutcome } from "../engine/auction";
import type { EngineConfig } from "../engine/config";
import { isTerminalStep } from "../engine/job";
import { formatHbar } from "../engine/money";
import { payBid } from "../engine/payments";
import { HOUSE, type JobEnd, type Ledger, type Mind, type MindId } from "../engine/types";
import type { JobBook } from "./findings";
import type { StepMsg } from "./messages";

/**
 * One job's steps, from the step messages: each auction is re-run with the engine's own rules and
 * compared, and each published payment is made in the replay's ledger.
 */

export interface StepsInput {
  readonly jobId: string;
  readonly mode: "train" | "test";
  readonly steps: readonly StepMsg[];
  readonly minds: readonly Mind[];
  readonly ledger: Ledger;
  readonly config: EngineConfig;
  readonly book: JobBook;
}

export interface PlayedSteps {
  /** The minds with the bids they earned in this job (none in a test). */
  readonly minds: readonly Mind[];
  /** After the bids were paid, before any reward. */
  readonly ledger: Ledger;
  readonly path: readonly MindId[];
  readonly finalAuthor: MindId | null;
  readonly end: JobEnd;
}

/** The minds the step message says were eligible; any that is not alive is a mismatch. */
function eligibleMinds(step: StepMsg, minds: readonly Mind[], input: StepsInput): Mind[] {
  const named = new Set(Object.keys(step.b));
  const eligible = minds.filter((mind) => named.has(mind.id));
  for (const id of named) {
    if (!minds.some((mind) => mind.id === id)) input.book.mismatch(`step ${step.s}: ${id} bid but is not alive`);
  }
  if (isTerminalStep(step.s, input.config)) {
    const closing = minds.filter((mind) => mind.terminal).map((mind) => mind.id);
    const same = closing.length === eligible.length && eligible.every((mind) => mind.terminal);
    if (!same) input.book.mismatch(`step ${step.s} is a closing step: every terminal mind (${closing.join(", ")}) and no other may bid; the message has ${[...named].join(", ")}`);
  }
  return eligible;
}

function compareAuction(step: StepMsg, auction: AuctionOutcome, book: JobBook): void {
  for (const [id, bid] of Object.entries(auction.bids)) {
    const published = step.b[id];
    if (published !== undefined && published !== bid) book.mismatch(`step ${step.s}: ${id} bid ${formatHbar(published)} HBAR; the bid rule gives ${formatHbar(bid)}`);
  }
  if (auction.winner !== step.w) book.mismatch(`step ${step.s}: the message names ${step.w} the winner; the auction gives ${auction.winner}`);
  const winning = step.b[step.w];
  if (winning === undefined) book.mismatch(`step ${step.s}: the winner ${step.w} made no bid`);
  else if (step.x !== winning) book.mismatch(`step ${step.s}: the winner paid ${formatHbar(step.x)} HBAR, not its bid of ${formatHbar(winning)}`);
}

function checkPlace(step: StepMsg, index: number, input: StepsInput, finished: boolean): void {
  if (step.s !== index + 1) input.book.mismatch(`step ${index + 1} has no message (the next one is step ${step.s})`);
  if (step.m !== input.mode) input.book.mismatch(`step ${step.s} is marked ${step.m} in a ${input.mode} job`);
  if (finished) input.book.mismatch(`step ${step.s} comes after the final answer`);
  if (step.s > input.config.maxSteps) input.book.mismatch(`step ${step.s} is past the step limit of ${input.config.maxSteps}`);
}

/** The bid paid, in the ledger: the winner pays the previous winner, or the house on step 1. */
function pay(step: StepMsg, at: { ledger: Ledger; minds: readonly Mind[] }, previous: MindId | null, input: StepsInput): Ledger {
  const paidTo = previous ?? HOUSE;
  if (step.p !== paidTo) input.book.mismatch(`step ${step.s}: the message says ${step.w} paid ${step.p}; the previous winner was ${paidTo}`);
  if (input.mode === "test") return at.ledger;
  // A mind that is not alive has been reported already; nothing can be paid to or from it.
  const alive = (id: MindId): boolean => at.minds.some((mind) => mind.id === id);
  if (!alive(step.w) || (previous !== null && !alive(previous))) return at.ledger;
  return payBid(at.ledger, step.w, previous, step.x).ledger;
}

function endOf(steps: number, finalAuthor: MindId | null, config: EngineConfig): JobEnd {
  if (finalAuthor !== null) return "final_answer";
  return steps >= config.maxSteps ? "step_limit" : "nobody_awake";
}

export function replaySteps(input: StepsInput): PlayedSteps {
  let minds = input.minds;
  let ledger = input.ledger;
  let previous: MindId | null = null;
  let finalAuthor: MindId | null = null;
  const path: MindId[] = [];
  for (const [index, step] of input.steps.entries()) {
    checkPlace(step, index, input, finalAuthor !== null);
    const eligible = eligibleMinds(step, minds, input);
    const auction = runAuction({ jobId: input.jobId, step: step.s, eligible, config: input.config, frozen: input.mode === "test" });
    if (auction === null) input.book.mismatch(`step ${step.s}: no living mind was eligible`);
    else compareAuction(step, auction, input.book);
    ledger = pay(step, { ledger, minds }, previous, input);
    if (auction !== null && input.mode === "train") minds = withNewBids(minds, auction.newBids);
    path.push(step.w);
    previous = step.w;
    if (step.f) finalAuthor = step.w;
  }
  return { minds, ledger, path, finalAuthor, end: endOf(input.steps.length, finalAuthor, input.config) };
}

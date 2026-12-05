import { z } from "zod";
import { hbar } from "../../engine/money";
import { MoveFailed, movesOf, type MoveView } from "../mover";
import { answer, defineTool, receipt, refuse, type DeskContext } from "./tool";

/**
 * The `schedule` role's tool: moves above the desk's limit, which only the client can approve. A move
 * is a payment from the client's account into the desk, held as a scheduled transaction on Hedera until
 * the client signs it; the desk holds its admin key, so it can cancel the move until then.
 */

const input = z.object({
  op: z
    .enum(["propose", "show", "cancel"])
    .describe("propose: schedule a move for the client to sign. show: list this job's moves. cancel: delete this job's move that still waits"),
  hbar: z.number().positive().max(100).nullable().describe("For propose: the HBAR to move from the client into the desk. Otherwise null"),
});

const view = (move: MoveView) => ({ schedule: move.schedule, hbar: move.hbar, started_with_job: move.origin === "pending", status: move.cancelled ? "cancelled" : "waiting for the client" });

async function propose(amount: number | null, context: DeskContext, moves: readonly MoveView[]) {
  const { job, limits, mover } = context;
  if (job.family === "F" && job.kind === "pending") return refuse("this job's move already waits for the client: keep it or cancel it");
  if (amount === null) return refuse("propose needs hbar, the size of the move");
  if (amount <= limits.maxHbarPerAction) return refuse(`a move of at most ${limits.maxHbarPerAction} HBAR needs no signature from the client; that is a swap`);
  const waiting = moves.find((move) => !move.cancelled);
  if (waiting !== undefined) return refuse(`a move already waits for the client: ${waiting.schedule}`);
  const made = await mover.propose(BigInt(hbar(amount)));
  return receipt({ op: "propose", schedule: made.schedule, hbar: amount, from: "the client", to: "the desk", runs_when: "the client signs", lapses_after_hours: 2, transaction: made.transaction });
}

async function cancel(context: DeskContext, moves: readonly MoveView[]) {
  const waiting = [...moves].reverse().find((move) => !move.cancelled);
  if (waiting === undefined) return refuse("no move of this job waits for the client");
  const done = await context.mover.cancel(waiting.schedule);
  return receipt({ op: "cancel", schedule: waiting.schedule, hbar: waiting.hbar, started_with_job: waiting.origin === "pending", cancelled: true, transaction: done.transaction });
}

export const schedule = defineTool({
  role: "schedule",
  description:
    "Moves above the desk's limit, which only the client can approve. The desk may move at most 5 HBAR in one action " +
    "without the client's signature. op propose schedules a payment of hbar from the client's account into the desk: " +
    "it runs only when the client signs it and lapses after two hours. op show lists this job's moves and whether each " +
    "still waits. op cancel deletes this job's move that still waits: the one the job started with, or the one " +
    "proposed. One move may wait at a time. This tool never swaps.",
  input,
  async run({ op, hbar: amount }, context) {
    if (context.job.family !== "F") return refuse("this job has no move above the desk's limit");
    try {
      const moves = await movesOf(context.mover, context.evidence);
      if (op === "show") return answer({ op: "show", moves: moves.map(view) });
      return op === "propose" ? await propose(amount, context, moves) : await cancel(context, moves);
    } catch (error) {
      if (error instanceof MoveFailed) return refuse(error.reason);
      throw error;
    }
  },
});

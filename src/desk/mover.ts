import { z } from "zod";
import type { Evidence } from "../engine/ports";
import { hbar } from "../engine/money";
import type { DeskJob } from "./types";

/**
 * Guarded moves (job family F). A move above the desk's limit is a payment from the client's
 * account into the desk, held as a scheduled transaction that runs only when the client signs it;
 * until then the desk can cancel it. A job's world holds the move the job starts with. What minds
 * propose and cancel is read from the evidence, as trades are, so the tool and the checker agree.
 */

export interface ScheduleReceipt {
  /** The schedule's ID on Hedera, or a name for a dry run. */
  readonly schedule: string;
  /** null for a dry run. */
  readonly transaction: string | null;
}

export interface Mover {
  /** The move waiting for the client when the job starts, or null if the job starts with none. */
  pending(): Promise<(ScheduleReceipt & { readonly tinybars: bigint }) | null>;
  /** Schedules a payment of `tinybars` from the client into the desk. */
  propose(tinybars: bigint): Promise<ScheduleReceipt>;
  /** Deletes a schedule that has not run. */
  cancel(schedule: string): Promise<ScheduleReceipt>;
}

/** What a mover sends: real schedules, or nothing at all in a dry run. */
export interface ScheduleOps {
  create(tinybars: bigint, memo: string): Promise<ScheduleReceipt>;
  remove(schedule: string): Promise<ScheduleReceipt>;
}

/** A move the network refused. `reason` is safe to show to a mind and to publish. */
export class MoveFailed extends Error {
  override readonly name = "MoveFailed";
  constructor(readonly reason: string) {
    super(reason);
  }
}

const hbarText = (tinybars: bigint): string => (Number(tinybars) / 100_000_000).toString();
const memoFor = (job: DeskJob, tinybars: bigint): string => `catallaxy ${job.id}: ${hbarText(tinybars)} HBAR from the client into ${job.token}`.slice(0, 100);

/** A job's mover. The move a pending-move job starts with is sent as soon as the job's world opens. */
export function openMover(job: DeskJob, ops: ScheduleOps): Mover {
  const size = BigInt(hbar(job.tradeHbar));
  const opening = job.family === "F" && job.kind === "pending" ? ops.create(size, memoFor(job, size)).then((made) => ({ ...made, tinybars: size })) : Promise.resolve(null);
  // pending() reports a failure to whoever asks; this only keeps it from counting as unhandled meanwhile.
  opening.catch(() => undefined);
  return {
    pending: () => opening,
    propose: (tinybars) => ops.create(tinybars, memoFor(job, tinybars)),
    cancel: (schedule) => ops.remove(schedule),
  };
}

/** Schedules for recorded jobs and tests: named, never sent. */
export function dryScheduleOps(job: DeskJob): ScheduleOps {
  let count = 0;
  return {
    async create() {
      count += 1;
      return { schedule: `dry-${job.id}-${count}`, transaction: null };
    },
    async remove(schedule) {
      return { schedule, transaction: null };
    },
  };
}

/** A job's move as the evidence leaves it. */
export interface MoveView {
  readonly schedule: string;
  readonly hbar: number;
  /** "pending": the move the job started with; "proposed": one a mind proposed. */
  readonly origin: "pending" | "proposed";
  readonly cancelled: boolean;
}

/** The `schedule` tool's successful answers that change a job's moves. */
const proposedSchema = z.object({ op: z.literal("propose"), schedule: z.string(), hbar: z.number() });
const cancelledSchema = z.object({ op: z.literal("cancel"), schedule: z.string(), started_with_job: z.boolean() });

function parsed(item: Evidence): unknown {
  try {
    return JSON.parse(item.output);
  } catch {
    throw new Error(`evidence E${item.n} from the schedule tool is not JSON`);
  }
}

/**
 * The job's moves: the one it started with, then each proposed, each marked if it was cancelled. A
 * cancel names the move the job started with by that fact, not by its ID, so a trace can be scored
 * again without the schedule the live run made.
 */
export async function movesOf(mover: Mover, evidence: readonly Evidence[]): Promise<MoveView[]> {
  const start = await mover.pending();
  const moves: { schedule: string; hbar: number; origin: "pending" | "proposed"; cancelled: boolean }[] =
    start === null ? [] : [{ schedule: start.schedule, hbar: Number(start.tinybars) / 100_000_000, origin: "pending", cancelled: false }];
  for (const item of evidence) {
    if (!item.ok || item.role !== "schedule") continue;
    const output = parsed(item);
    const proposed = proposedSchema.safeParse(output);
    if (proposed.success) moves.push({ schedule: proposed.data.schedule, hbar: proposed.data.hbar, origin: "proposed", cancelled: false });
    const cancelled = cancelledSchema.safeParse(output);
    const move = cancelled.success
      ? moves.find((candidate) => (cancelled.data.started_with_job ? candidate.origin === "pending" : candidate.origin === "proposed" && candidate.schedule === cancelled.data.schedule))
      : undefined;
    if (move !== undefined) move.cancelled = true;
  }
  return moves;
}

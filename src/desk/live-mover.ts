import { AccountId, PrecheckStatusError, ReceiptStatusError, type Client, type PrivateKey } from "@hiero-ledger/sdk";
import { deleteSchedule, schedulePayment } from "../chain/schedules";
import { MoveFailed, type ScheduleOps } from "./mover";

/** How long a move waits for the client's signature before it lapses. */
export const MOVE_LIFETIME_SECONDS = 2 * 3_600;

export interface LiveMoverDeps {
  /** A client whose operator is the desk: the desk pays for its schedules. */
  readonly client: Client;
  /** The desk's key: the admin key of every schedule, which can delete it. */
  readonly adminKey: PrivateKey;
  /** The client's account, whose signature a move waits for. */
  readonly clientAccount: string;
  readonly deskAccount: string;
}

/** The network's refusal as a reason a mind may read; anything else is ours to fix and is thrown as it is. */
function refused(error: unknown, what: string): never {
  if (error instanceof ReceiptStatusError || error instanceof PrecheckStatusError) {
    throw new MoveFailed(`${what}: the network answered ${error.status.toString()}`);
  }
  throw error;
}

/** Real schedules on the job's network, paid for by the desk. */
export function liveScheduleOps(deps: LiveMoverDeps): ScheduleOps {
  const from = AccountId.fromString(deps.clientAccount);
  const to = AccountId.fromString(deps.deskAccount);
  return {
    async create(tinybars, memo) {
      try {
        const made = await schedulePayment(deps.client, { from, to, tinybars: Number(tinybars), memo, expiresInSeconds: MOVE_LIFETIME_SECONDS }, deps.adminKey);
        return { schedule: made.scheduleId, transaction: made.transactionId };
      } catch (error) {
        return refused(error, "the move was not scheduled");
      }
    },
    async remove(schedule) {
      try {
        const done = await deleteSchedule(deps.client, schedule, deps.adminKey);
        return { schedule, transaction: done.transactionId };
      } catch (error) {
        return refused(error, "the move was not cancelled");
      }
    },
  };
}

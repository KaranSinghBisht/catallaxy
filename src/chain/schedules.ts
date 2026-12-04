import {
  Hbar,
  ScheduleCreateTransaction,
  ScheduleDeleteTransaction,
  ScheduleId,
  ScheduleSignTransaction,
  Timestamp,
  TransferTransaction,
  type AccountId,
  type Client,
  type PrivateKey,
} from "@hiero-ledger/sdk";
import { z } from "zod";
import type { Receipt } from "./accounts";
import { ChainError, type Network } from "./client";
import { mirrorGet } from "./mirror";

/**
 * Guarded moves (job family F): a payment from the client's account held as a scheduled
 * transaction until the client signs it. The desk creates it with an admin key, so it can delete
 * it while the client's signature is missing. Signatures on the creation count toward the
 * scheduled payment, so the client's key never signs the creation.
 */

export interface ScheduledPayment {
  /** The client, whose signature the payment waits for. */
  readonly from: AccountId;
  readonly to: AccountId;
  readonly tinybars: number;
  /** At most 100 bytes. */
  readonly memo: string;
  /** How long the schedule waits for the client's signature before it lapses. */
  readonly expiresInSeconds: number;
}

/** Creates the schedule; the client's operator pays and the admin key signs. */
export async function schedulePayment(client: Client, payment: ScheduledPayment, adminKey: PrivateKey): Promise<Receipt & { scheduleId: string }> {
  if (!Number.isInteger(payment.tinybars) || payment.tinybars <= 0) throw new ChainError("a scheduled payment moves a positive whole number of tinybars");
  const inner = new TransferTransaction()
    .addHbarTransfer(payment.from, Hbar.fromTinybars(-payment.tinybars))
    .addHbarTransfer(payment.to, Hbar.fromTinybars(payment.tinybars));
  const create = await new ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setAdminKey(adminKey.publicKey)
    .setScheduleMemo(payment.memo)
    .setExpirationTime(Timestamp.fromDate(new Date(Date.now() + payment.expiresInSeconds * 1000)))
    .setWaitForExpiry(false)
    .freezeWith(client);
  const response = await (await create.sign(adminKey)).execute(client);
  const receipt = await response.getReceipt(client);
  if (receipt.scheduleId === null) throw new ChainError("the schedule's creation returned no schedule ID");
  return { scheduleId: receipt.scheduleId.toString(), transactionId: response.transactionId.toString() };
}

/** Deletes a schedule that has not run. Only its admin key can. */
export async function deleteSchedule(client: Client, scheduleId: string, adminKey: PrivateKey): Promise<Receipt> {
  const remove = await new ScheduleDeleteTransaction().setScheduleId(ScheduleId.fromString(scheduleId)).freezeWith(client);
  const response = await (await remove.sign(adminKey)).execute(client);
  await response.getReceipt(client);
  return { transactionId: response.transactionId.toString() };
}

/** Adds a signature to a schedule; the payment runs once every key it needs has signed. */
export async function signSchedule(client: Client, scheduleId: string, key: PrivateKey): Promise<Receipt> {
  const signing = await new ScheduleSignTransaction().setScheduleId(ScheduleId.fromString(scheduleId)).freezeWith(client);
  const response = await (await signing.sign(key)).execute(client);
  await response.getReceipt(client);
  return { transactionId: response.transactionId.toString() };
}

const scheduleSchema = z.object({
  schedule_id: z.string(),
  creator_account_id: z.string(),
  memo: z.string(),
  deleted: z.boolean(),
  executed_timestamp: z.string().nullable(),
  expiration_time: z.string().nullable().optional(),
});
export type MirrorSchedule = z.infer<typeof scheduleSchema>;

/** A schedule as the mirror node shows it, or null if it does not know the ID (yet). */
export async function mirrorSchedule(network: Network, scheduleId: string): Promise<MirrorSchedule | null> {
  if (!/^0\.0\.\d+$/.test(scheduleId)) throw new ChainError(`not a schedule ID: ${scheduleId}`);
  const body = await mirrorGet(network, `/api/v1/schedules/${scheduleId}`);
  if (body === null) return null;
  const parsed = scheduleSchema.safeParse(body);
  if (!parsed.success) throw new ChainError(`the mirror node's record of schedule ${scheduleId} is not in the expected shape`);
  return parsed.data;
}

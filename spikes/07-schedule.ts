import { AccountId, Hbar, type Client } from "@hiero-ledger/sdk";
import { createAccount } from "../src/chain/accounts";
import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { clientKey, deskKey, evmAddressOf } from "../src/chain/keys";
import { mirrorAccount, mirrorBalance, waitForMirror } from "../src/chain/mirror";
import { deleteSchedule, mirrorSchedule, schedulePayment, signSchedule } from "../src/chain/schedules";
import { hbar } from "../src/engine/money";
import { funderClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike 07 (spec §11, S5): a guarded move. A payment from the client's account is scheduled with the
 * desk's key as admin; it waits for the client's signature, the admin key deletes it, and a second one
 * runs once the client signs. The funding account pays and receives, so the house and the desk, which
 * a run may be using, are not touched.
 *
 *   npx tsx spikes/07-schedule.ts
 */

const CLIENT_FLOAT_HBAR = 30;

async function ensureClient(funder: Client, seed: string): Promise<AccountId> {
  const key = clientKey(seed);
  const existing = await mirrorAccount("testnet", evmAddressOf(key));
  if (existing !== null && !existing.deleted) return AccountId.fromString(existing.account);
  const created = await createAccount(funder, key, hbar(CLIENT_FLOAT_HBAR), "Catallaxy client (signs moves above the desk's limit)");
  writeDeployment({ ...readDeployment("testnet"), client: created.accountId.toString() });
  say(`- Created the client ${created.accountId.toString()} with ${CLIENT_FLOAT_HBAR} HBAR: ${link("transaction", created.transactionId)}`);
  await waitForMirror(() => mirrorAccount("testnet", created.accountId.toString()));
  return created.accountId;
}

async function main(): Promise<void> {
  const env = testnetEnv();
  const funder = funderClient(env);
  const admin = deskKey(env.MIND_SEED);
  const funding = AccountId.fromString(env.HEDERA_OPERATOR_ID);
  try {
    const client = await ensureClient(funder, env.MIND_SEED);
    const before = await mirrorBalance("testnet", client.toString());
    say(`Client ${client.toString()}: ${before === null ? "?" : Hbar.fromTinybars(before).toString()}`);

    // 1. A move of 20 HBAR waits for the client; the admin key deletes it.
    const held = await schedulePayment(funder, { from: client, to: funding, tinybars: hbar(20), memo: "catallaxy spike 07: guarded move", expiresInSeconds: 3_600 }, admin);
    say(`1. Scheduled 20 HBAR from the client as ${held.scheduleId}: ${link("transaction", held.transactionId)}`);
    const pending = await waitForMirror(() => mirrorSchedule("testnet", held.scheduleId));
    say(`   Mirror node: deleted=${pending.deleted}, executed=${pending.executed_timestamp ?? "no"}, expires ${pending.expiration_time ?? "?"}`);
    if (pending.deleted || pending.executed_timestamp !== null) throw new Error("the schedule should be waiting for the client");
    const removed = await deleteSchedule(funder, held.scheduleId, admin);
    say(`   Deleted with the admin key: ${link("transaction", removed.transactionId)}`);
    const gone = await waitForMirror(async () => {
      const seen = await mirrorSchedule("testnet", held.scheduleId);
      return seen !== null && seen.deleted ? seen : null;
    });
    say(`   Mirror node: deleted=${gone.deleted}, executed=${gone.executed_timestamp ?? "no"}`);

    // 2. A move of 1 HBAR runs once the client signs.
    const approved = await schedulePayment(funder, { from: client, to: funding, tinybars: hbar(1), memo: "catallaxy spike 07: approved move", expiresInSeconds: 3_600 }, admin);
    say(`2. Scheduled 1 HBAR from the client as ${approved.scheduleId}: ${link("transaction", approved.transactionId)}`);
    const signed = await signSchedule(funder, approved.scheduleId, clientKey(env.MIND_SEED));
    say(`   Signed as the client: ${link("transaction", signed.transactionId)}`);
    const ran = await waitForMirror(async () => {
      const seen = await mirrorSchedule("testnet", approved.scheduleId);
      return seen !== null && seen.executed_timestamp !== null ? seen : null;
    });
    say(`   Mirror node: executed at ${ran.executed_timestamp ?? "?"}`);

    const after = await waitForMirror(async () => {
      const balance = await mirrorBalance("testnet", client.toString());
      return balance !== null && before !== null && balance < before ? balance : null;
    });
    say(`Client after: ${Hbar.fromTinybars(after).toString()} (1 HBAR left with the approved move; the deleted one moved nothing)`);
    writeDeployment({ ...readDeployment("testnet"), spikes: { ...readDeployment("testnet").spikes, "07-deleted": held.scheduleId, "07-approved": approved.scheduleId } });
  } finally {
    funder.close();
  }
}

run("spike 07", main);

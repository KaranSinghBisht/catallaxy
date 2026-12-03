import { createAccount, deleteAccount, transferHbar } from "../src/chain/accounts";
import { deriveKey } from "../src/chain/keys";
import { mirrorAccount, mirrorBalance, waitForMirror } from "../src/chain/mirror";
import { formatHbar, hbar } from "../src/engine/money";
import { houseClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike: can the house create mind accounts, settle a transfer that several minds sign while the
 * house pays the fee, and delete a mind with its balance swept to the house?
 *
 * Usage: npx tsx spikes/01-accounts.ts
 */
/** Reads a balance from the mirror node, waiting until it shows `expected` when one is given. */
async function balanceOnceSeen(id: string, expected: number | null): Promise<number> {
  if (expected === null) await new Promise((resolve) => setTimeout(resolve, 6_000));
  return waitForMirror(async () => {
    const balance = await mirrorBalance("testnet", id);
    return balance !== null && (expected === null || balance === expected) ? balance : null;
  });
}

run("spike 01", async () => {
  const env = testnetEnv();
  const { client, id: house } = await houseClient(env);
  try {
    say(`House: ${house.toString()} ${link("account", house.toString())}`);
    const stamp = Date.now();
    const keyA = deriveKey(env.MIND_SEED, `spike/${stamp}/a`);
    const keyB = deriveKey(env.MIND_SEED, `spike/${stamp}/b`);

    const a = await createAccount(client, keyA, hbar(0.5), "Catallaxy spike mind A");
    const b = await createAccount(client, keyB, hbar(0.5), "Catallaxy spike mind B");
    say(`1. Created A ${a.accountId.toString()} and B ${b.accountId.toString()} with 0.5 HBAR each`);
    say(`   ${link("transaction", a.transactionId)}`);
    say(`   ${link("transaction", b.transactionId)}`);

    const houseBefore = await balanceOnceSeen(house.toString(), null);
    const settled = await transferHbar(
      client,
      [
        { accountId: a.accountId, amount: -hbar(0.1) },
        { accountId: b.accountId, amount: -hbar(0.05) },
        { accountId: house, amount: hbar(0.15) },
      ],
      [keyA, keyB],
      "catallaxy spike: two minds pay, the house pays the fee",
    );
    say(`2. Multi-signer transfer: ${link("transaction", settled.transactionId)}`);
    const balanceA = await balanceOnceSeen(a.accountId.toString(), hbar(0.4));
    const balanceB = await balanceOnceSeen(b.accountId.toString(), hbar(0.45));
    const houseAfter = await balanceOnceSeen(house.toString(), null);
    say(`   A ${formatHbar(balanceA)} (expected 0.4), B ${formatHbar(balanceB)} (expected 0.45)`);
    say(`   House change ${formatHbar(houseAfter - houseBefore)} = +0.15 minus the fee it paid`);

    const deleted = await deleteAccount(client, a.accountId, keyA, house);
    say(`3. Deleted A with a sweep to the house: ${link("transaction", deleted.transactionId)}`);

    const seen = await waitForMirror(async () => {
      const account = await mirrorAccount("testnet", a.accountId.toString());
      return account !== null && account.deleted ? account : null;
    });
    say(`   Mirror node shows A deleted: ${String(seen.deleted)} ${link("account", a.accountId.toString())}`);

    const afterSweep = await balanceOnceSeen(house.toString(), null);
    say(`   House change ${formatHbar(afterSweep - houseAfter)} = +0.4 minus the fee it paid`);

    const tidy = await deleteAccount(client, b.accountId, keyB, house);
    say(`4. Tidied up B: ${link("transaction", tidy.transactionId)}`);
  } finally {
    client.close();
  }
});

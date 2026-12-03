import {
  AccountCreateTransaction,
  AccountDeleteTransaction,
  Hbar,
  TransferTransaction,
  type AccountId,
  type Client,
  type PrivateKey,
} from "@hiero-ledger/sdk";
import { ChainError } from "./client";

/** Account operations. In every one the client's operator pays the fee. */

export interface Receipt {
  readonly transactionId: string;
}

/** Creates an ECDSA account whose alias is the key's EVM address, funded by the operator. */
export async function createAccount(
  client: Client,
  key: PrivateKey,
  initialTinybars: number,
  memo: string,
  options: { readonly acceptAnyToken?: boolean } = {},
): Promise<Receipt & { accountId: AccountId }> {
  const create = new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key.publicKey)
    .setInitialBalance(Hbar.fromTinybars(initialTinybars))
    .setAccountMemo(memo);
  // -1 = no limit: the account can receive any token without associating it first.
  if (options.acceptAnyToken === true) create.setMaxAutomaticTokenAssociations(-1);
  const transaction = await create.freezeWith(client);
  const response = await (await transaction.sign(key)).execute(client);
  const receipt = await response.getReceipt(client);
  if (receipt.accountId === null) throw new ChainError("account creation returned no account ID");
  return { accountId: receipt.accountId, transactionId: response.transactionId.toString() };
}

/** Deletes an account; its whole balance goes to `sweepTo`. The deleted account's key must sign. */
export async function deleteAccount(
  client: Client,
  accountId: AccountId,
  key: PrivateKey,
  sweepTo: AccountId,
): Promise<Receipt> {
  const transaction = await new AccountDeleteTransaction()
    .setAccountId(accountId)
    .setTransferAccountId(sweepTo)
    .freezeWith(client);
  const response = await (await transaction.sign(key)).execute(client);
  await response.getReceipt(client);
  return { transactionId: response.transactionId.toString() };
}

export interface HbarLeg {
  readonly accountId: AccountId;
  /** Tinybars; negative means the account pays. */
  readonly amount: number;
}

/**
 * One HBAR transfer with several parties. Every paying account's key must be in `signers`
 * (the operator signs by itself). At most 10 legs; they must sum to zero.
 */
export async function transferHbar(
  client: Client,
  legs: readonly HbarLeg[],
  signers: readonly PrivateKey[],
  memo: string,
): Promise<Receipt> {
  const transaction = new TransferTransaction().setTransactionMemo(memo);
  for (const leg of legs) transaction.addHbarTransfer(leg.accountId, Hbar.fromTinybars(leg.amount));
  const frozen = await transaction.freezeWith(client);
  for (const key of signers) await frozen.sign(key);
  const response = await frozen.execute(client);
  await response.getReceipt(client);
  return { transactionId: response.transactionId.toString() };
}

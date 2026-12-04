import { AccountId, TopicId, type Client, type PrivateKey } from "@hiero-ledger/sdk";
import type { ChainPort, Topic } from "../engine/ports";
import type { Transfer } from "../engine/settlement";
import { HOUSE, type Mind, type MindId } from "../engine/types";
import { createAccount, deleteAccount, transferHbar } from "./accounts";
import { ChainError, type Network } from "./client";
import { evmAddressOf, mindKey } from "./keys";
import { mirrorAccount } from "./mirror";
import { submitMessage } from "./topics";

/**
 * The engine's chain port on Hedera. The client's operator is the house, so the house pays every
 * fee and a mind's balance changes only by what the engine tells it to.
 */

export interface HederaChainOptions {
  readonly network: Network;
  /** A client whose operator is the house. */
  readonly client: Client;
  readonly house: AccountId;
  readonly houseKey: PrivateKey;
  readonly seed: string;
  /** Names this population; see `mindKey`. */
  readonly run: string;
  readonly topics: Readonly<Record<Topic, string>>;
}

interface MindAccount {
  readonly accountId: AccountId;
  readonly key: PrivateKey;
}

export class HederaChain implements ChainPort {
  private readonly minds = new Map<MindId, MindAccount>();
  /** Every transaction this adapter sent, in order, for the run's record. */
  readonly transactions: { what: string; transactionId: string }[] = [];

  constructor(private readonly options: HederaChainOptions) {}

  accountOf(mind: MindId): string {
    return this.known(mind).accountId.toString();
  }

  /** After a restart: finds a living mind's account by the address its key derives. */
  async restore(mind: Pick<Mind, "id" | "serial">): Promise<void> {
    const key = mindKey(this.options.seed, mind.serial, this.options.run);
    const found = await mirrorAccount(this.options.network, evmAddressOf(key));
    if (found === null || found.deleted) throw new ChainError(`no live account for ${mind.id}`);
    this.minds.set(mind.id, { accountId: AccountId.fromString(found.account), key });
  }

  /**
   * Creates the mind's account. If the last attempt was cut short after the account was made (it
   * exists, alive, with exactly this funding and nothing else known about it), that account is used.
   */
  async openAccount(mind: Mind, amount: number): Promise<void> {
    if (this.minds.has(mind.id)) throw new ChainError(`${mind.id} already has an account`);
    const key = mindKey(this.options.seed, mind.serial, this.options.run);
    const existing = await mirrorAccount(this.options.network, evmAddressOf(key));
    if (existing !== null && !existing.deleted) {
      if (existing.balance.balance !== amount) throw new ChainError(`an account for ${mind.id} already exists with a different balance`);
      this.minds.set(mind.id, { accountId: AccountId.fromString(existing.account), key });
      this.note(`open ${mind.id}: found ${existing.account} from an earlier attempt`, "none");
      return;
    }
    const memo = `Catallaxy mind ${mind.id} (${mind.role}, generation ${mind.generation})`;
    const created = await createAccount(this.options.client, key, amount, memo);
    this.minds.set(mind.id, { accountId: created.accountId, key });
    this.note(`open ${mind.id} as ${created.accountId.toString()}`, created.transactionId);
  }

  async closeAccount(mind: MindId): Promise<void> {
    const account = this.known(mind);
    const deleted = await deleteAccount(this.options.client, account.accountId, account.key, this.options.house);
    this.minds.delete(mind);
    this.note(`close ${mind}`, deleted.transactionId);
  }

  /**
   * Sends the transfers one after another. Every account is looked up before the first is sent, so
   * an unknown account stops the settlement before any money moves. If a later transfer fails, the
   * error says which ones went through, because they cannot be taken back.
   */
  async settle(memo: string, transfers: readonly Transfer[]): Promise<readonly string[]> {
    const prepared = transfers.map((legs) => ({
      hbarLegs: legs.map((leg) => ({ accountId: leg.account === HOUSE ? this.options.house : this.known(leg.account).accountId, amount: leg.amount })),
      signers: legs.filter((leg) => leg.account !== HOUSE && leg.amount < 0).map((leg) => this.known(leg.account).key),
    }));
    const ids: string[] = [];
    for (const { hbarLegs, signers } of prepared) {
      try {
        const sent = await transferHbar(this.options.client, hbarLegs, signers, `catallaxy ${memo}`.slice(0, 100));
        this.note(memo, sent.transactionId);
        ids.push(sent.transactionId);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "unknown error";
        throw new ChainError(`"${memo}": transfer ${ids.length + 1} of ${prepared.length} failed (${reason}); already sent: ${ids.join(", ") || "none"}`);
      }
    }
    return ids;
  }

  async publish(topic: Topic, message: Readonly<Record<string, unknown>>): Promise<void> {
    const topicId = TopicId.fromString(this.options.topics[topic]);
    // Several runs write to the same topics, so every message says which run it belongs to.
    const sent = await submitMessage(this.options.client, topicId, { ...message, run: this.options.run }, this.options.houseKey);
    this.note(`${topic} #${sent.sequence}`, sent.transactionId);
  }

  private known(mind: MindId): MindAccount {
    const account = this.minds.get(mind);
    if (account === undefined) throw new ChainError(`no account known for ${mind}`);
    return account;
  }

  private note(what: string, transactionId: string): void {
    this.transactions.push({ what, transactionId });
  }
}

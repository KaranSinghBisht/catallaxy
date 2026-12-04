import type { FakeChain } from "../chain/fake";
import type { Topic } from "../engine/ports";
import { HOUSE } from "../engine/types";
import type { ChainReader, TopicEntry, TopicReader } from "./source";

/**
 * The fake chain as the replay's sources, for tests: its topics as the mirror node would show them,
 * and its transfers and balances under the accounts it hands out (`fake.<mind>`).
 */

export type TopicMessages = Readonly<Record<Topic, readonly Readonly<Record<string, unknown>>[]>>;

/** Tags every message with the run's name, as `HederaChain.publish` does. Pass `run: null` for messages already tagged. */
export function fakeTopics(messages: TopicMessages, run: string | null): TopicReader {
  return {
    read: async (topic): Promise<TopicEntry[]> =>
      messages[topic].map((body, index) => ({ topic, sequence: index + 1, timestamp: null, body: run === null ? body : { ...body, run } })),
  };
}

const MIND_ACCOUNT = /^fake\.(.+)$/;
const FAKE_TX = /^fake-tx-(\d+)$/;

export function fakeLedger(chain: FakeChain): ChainReader {
  return {
    transaction: async (id) => {
      const match = FAKE_TX.exec(id);
      const sent = match === null ? undefined : chain.transfers[Number(match[1]) - 1];
      if (sent === undefined) return null;
      const legs = sent.legs.map((leg) => ({ account: leg.account === HOUSE ? "fake.house" : `fake.${leg.account}`, amount: leg.amount }));
      return { status: "SUCCESS", legs };
    },
    account: async (id) => {
      const mind = MIND_ACCOUNT.exec(id)?.[1];
      if (mind === undefined) return null;
      const balance = chain.balances.get(mind);
      if (balance !== undefined) return { balance, deleted: false };
      return chain.closed.includes(mind) ? { balance: 0, deleted: true } : null;
    },
  };
}

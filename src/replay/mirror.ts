import { z } from "zod";
import type { Topic } from "../engine/ports";
import type { ChainAccount, ChainReader, ChainTransfer, TopicEntry, TopicReader } from "./source";

/**
 * The replay's sources on the Hedera mirror node (read-only, no key). `get` fetches one path and
 * returns the parsed JSON, or null on 404; the command passes `mirrorGet` from src/chain/mirror.ts.
 * Every answer is checked against a schema before it is used.
 */

export type MirrorGet = (path: string) => Promise<unknown>;

export class MirrorShapeError extends Error {
  override readonly name = "MirrorShapeError";
}

/** A run of a few hundred jobs fits in far fewer pages; past this, something is wrong. */
const MAX_PAGES = 500;
const PAGE = 100;

const pageSchema = z.object({
  messages: z.array(
    z.object({
      sequence_number: z.number().int().positive(),
      consensus_timestamp: z.string(),
      message: z.string(),
    }),
  ),
  links: z.object({ next: z.string().nullable() }),
});

const transactionsSchema = z.object({
  transactions: z.array(
    z.object({
      result: z.string(),
      nonce: z.number().int().optional(),
      scheduled: z.boolean().optional(),
      transfers: z.array(z.object({ account: z.string(), amount: z.number().int() })),
    }),
  ),
});

const accountSchema = z.object({
  deleted: z.boolean(),
  balance: z.object({ balance: z.number().int() }),
});

const ENTITY = /^\d+\.\d+\.\d+$/;
/** The SDK's form, "0.0.1234@1700000000.123456789"; the mirror node's is "0.0.1234-1700000000-123456789". */
const TRANSACTION_ID = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/;

function parse<T>(schema: z.ZodType<T>, body: unknown, path: string): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new MirrorShapeError(`the mirror node's answer for ${path} is not in the expected shape`);
  return parsed.data;
}

/** A message's text as JSON, or `undefined` when it is not JSON (the replay then counts it as no run's). */
function decode(base64: string): unknown {
  const text = Buffer.from(base64, "base64").toString("utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

export class MirrorTopics implements TopicReader {
  constructor(
    private readonly topics: Readonly<Record<Topic, string>>,
    private readonly get: MirrorGet,
  ) {}

  async read(topic: Topic): Promise<TopicEntry[]> {
    const id = this.topics[topic];
    if (!ENTITY.test(id)) throw new MirrorShapeError(`the ${topic} topic's ID is not an entity ID`);
    const first = `/api/v1/topics/${id}/messages?limit=${PAGE}&order=asc`;
    const entries: TopicEntry[] = [];
    let path: string | null = first;
    for (let page = 0; path !== null; page += 1) {
      if (page >= MAX_PAGES) throw new MirrorShapeError(`the ${topic} topic has more than ${MAX_PAGES} pages`);
      const body = await this.get(path);
      if (body === null) throw new MirrorShapeError(`the mirror node has no topic ${id}`);
      const { messages, links }: z.infer<typeof pageSchema> = parse(pageSchema, body, path);
      for (const message of messages) {
        entries.push({ topic, sequence: message.sequence_number, timestamp: message.consensus_timestamp, body: decode(message.message) });
      }
      // Only ever follow the same topic's next page on the same mirror node.
      if (links.next !== null && !links.next.startsWith(`/api/v1/topics/${id}/messages?`)) throw new MirrorShapeError(`an unexpected next page for the ${topic} topic`);
      path = links.next;
    }
    return entries;
  }
}

export class MirrorChain implements ChainReader {
  constructor(private readonly get: MirrorGet) {}

  async transaction(id: string): Promise<ChainTransfer | null> {
    const match = TRANSACTION_ID.exec(id);
    if (match === null) return { status: "not a transaction ID", legs: [] };
    const path = `/api/v1/transactions/${match[1]}-${match[2]}-${match[3]}`;
    const body = await this.get(path);
    if (body === null) return null;
    // The transaction itself, not a child or a scheduled one that shares its ID.
    const parent = parse(transactionsSchema, body, path).transactions.find((item) => (item.nonce ?? 0) === 0 && item.scheduled !== true);
    return parent === undefined ? null : { status: parent.result, legs: parent.transfers };
  }

  async account(id: string): Promise<ChainAccount | null> {
    if (!ENTITY.test(id)) return null;
    const path = `/api/v1/accounts/${id}?transactions=false`;
    const body = await this.get(path);
    if (body === null) return null;
    const account = parse(accountSchema, body, path);
    return { balance: account.balance.balance, deleted: account.deleted };
  }
}

import { z } from "zod";
import { DataError, fetchJson, type Fetcher } from "../data/fetchJson";
import { isAccountId } from "../lib/format";

/** Reading the engine's HCS topics from the public mirror node. Bodies are base64 JSON. */

const rawMessageSchema = z.object({
  sequence_number: z.number().int().positive(),
  consensus_timestamp: z.string(),
  message: z.string(),
});

const pageSchema = z.object({
  messages: z.array(rawMessageSchema),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
});

export interface TopicMessage {
  readonly sequence: number;
  readonly timestamp: string;
  /** The decoded JSON body; checked against the message shapes by the caller. */
  readonly body: unknown;
}

export interface TopicPage {
  readonly messages: readonly TopicMessage[];
  /** Bodies that were not JSON. They are counted, not hidden. */
  readonly undecodable: number;
  /** True when the last page was reached; false when the page limit stopped the read early. */
  readonly complete: boolean;
}

export function decodeBody(encoded: string): unknown {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
}

function decodeAll(raw: readonly z.infer<typeof rawMessageSchema>[]): { messages: TopicMessage[]; undecodable: number } {
  const messages: TopicMessage[] = [];
  let undecodable = 0;
  for (const item of raw) {
    try {
      messages.push({ sequence: item.sequence_number, timestamp: item.consensus_timestamp, body: decodeBody(item.message) });
    } catch {
      undecodable += 1;
    }
  }
  return { messages, undecodable };
}

export interface ReadOptions {
  readonly mirrorBase: string;
  readonly topic: string;
  /** Only messages after this sequence number are read. */
  readonly after: number;
  readonly fetcher?: Fetcher;
  readonly signal?: AbortSignal;
  readonly maxPages?: number;
}

const PAGE_SIZE = 100;
const NEXT_PATH = /^\/api\/v1\/topics\/\d+\.\d+\.\d+\/messages\?/;

/** Reads a topic from `after` onward, following the mirror node's page links up to `maxPages`. */
export async function readTopic(options: ReadOptions): Promise<TopicPage> {
  if (!isAccountId(options.topic)) throw new DataError(`"${options.topic}" is not a topic ID`);
  const maxPages = options.maxPages ?? 20;
  // The mirror node refuses a sequence number of 0 ("gt:0" answers 400), so ask from the next one.
  const first = `/api/v1/topics/${options.topic}/messages?limit=${PAGE_SIZE}&order=asc&sequencenumber=gte:${options.after + 1}`;
  const init: RequestInit = options.signal === undefined ? {} : { signal: options.signal };
  const messages: TopicMessage[] = [];
  let undecodable = 0;
  let path: string | null = first;
  for (let page = 0; path !== null && page < maxPages; page += 1) {
    const body: z.infer<typeof pageSchema> = await fetchJson(`${options.mirrorBase}${path}`, pageSchema, options.fetcher, init);
    const decoded = decodeAll(body.messages);
    messages.push(...decoded.messages);
    undecodable += decoded.undecodable;
    const next: string | null | undefined = body.links?.next;
    path = next !== undefined && next !== null && NEXT_PATH.test(next) ? next : null;
  }
  return { messages, undecodable, complete: path === null };
}

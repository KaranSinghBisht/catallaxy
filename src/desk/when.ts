import { z } from "zod";
import type { Network } from "../chain/client";
import { mirrorGet } from "../chain/mirror";
import type { Snapshot } from "./types";

/** Times as briefs and tools give them, and the block a time falls in. */

const CONSENSUS = /^(\d{1,12})\.(\d{9})$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Seconds since 1970 for an ISO 8601 time with a zone, or a Hedera timestamp ("seconds.nanoseconds"); null for anything else. */
export function secondsOf(when: string): number | null {
  const consensus = CONSENSUS.exec(when);
  if (consensus !== null) return Number(consensus[1]) + Number(consensus[2]) / 1e9;
  if (!ISO.test(when)) return null;
  const ms = Date.parse(when);
  return Number.isNaN(ms) ? null : ms / 1000;
}

/** A Hedera timestamp for a time in seconds, to the millisecond. */
export function consensusOf(seconds: number): string {
  const millis = Math.round(seconds * 1000);
  return `${Math.floor(millis / 1000)}.${String(millis % 1000).padStart(3, "0")}000000`;
}

/** A time as briefs give it: ISO 8601 in UTC, to the second. */
export const isoSecond = (seconds: number): string => new Date(Math.floor(seconds) * 1000).toISOString().replace(".000Z", "Z");

const blocksSchema = z.object({
  blocks: z.array(z.object({ number: z.number().int().positive(), timestamp: z.object({ from: z.string().regex(/^\d+\.\d{9}$/) }) })),
});

/** The last block that started at or before `seconds`, per the mirror node. */
export async function blockAt(network: Network, seconds: number): Promise<Snapshot> {
  const body = await mirrorGet(network, `/api/v1/blocks?timestamp=lte:${consensusOf(seconds)}&order=desc&limit=1`);
  const block = blocksSchema.parse(body ?? { blocks: [] }).blocks[0];
  if (block === undefined) throw new Error(`the ${network} mirror node has no block at or before ${consensusOf(seconds)}`);
  return { block: block.number, timestamp: block.timestamp.from };
}

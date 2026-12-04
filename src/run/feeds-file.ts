import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import type { ScoutedFeed } from "../desk/scout";

/** The file `npm run scout:feeds` writes: Chainlink against each covered token's V1 pool, at its scout's block. */

export const FEEDS_FILE = "jobs/feeds-scouted.json";

const bookSchema = z.record(z.string(), z.object({ pair: z.string(), gapBp: z.number().int().nullable(), ageSeconds: z.number().int().min(0) }));
export type FeedBook = Readonly<Record<string, ScoutedFeed>>;

export const feedKey = (network: string, token: string, block: number): string => `${network}:${token}:${block}`;

/** The book, or an empty one if the file has not been written: then no rule has an oracle condition. */
export function readFeedBook(path: string): FeedBook {
  return existsSync(path) ? bookSchema.parse(JSON.parse(readFileSync(path, "utf8"))) : {};
}

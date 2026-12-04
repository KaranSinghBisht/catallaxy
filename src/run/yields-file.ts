import { readFileSync } from "node:fs";
import { z } from "zod";
import type { PlaceMoment } from "../desk/draft-place";
import { snapshotSchema, yieldPoolSchema } from "../desk/types";

/** The file `npm run scout:yields` writes: the pools DeFiLlama tracked on Hedera at recorded moments. */

const figuresSchema = z.object({
  pool: z.string(),
  date: z.string(),
  tvlUsd: z.number(),
  apyPct: z.number(),
  feesPct: z.number(),
  rewardsPct: z.number(),
});
const candidateSchema = z.object({ listing: yieldPoolSchema, figures: figuresSchema, frozen: z.array(z.string()) });
export const yieldsFileSchema = z.object({
  network: z.literal("mainnet"),
  moments: z.array(z.object({ snapshot: snapshotSchema, candidates: z.array(candidateSchema) })),
  skipped: z.array(z.string()),
});
export type YieldsFile = z.infer<typeof yieldsFileSchema>;

export function readPlaceMoments(path: string): PlaceMoment[] {
  return yieldsFileSchema.parse(JSON.parse(readFileSync(path, "utf8"))).moments;
}

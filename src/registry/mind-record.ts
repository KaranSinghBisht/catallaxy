import { readFileSync } from "node:fs";
import { z } from "zod";
import type { MindRecord } from "../engine/ports";

/** A mind's public record, checked whenever it comes back from a file or the chain. */
export const mindRecordSchema = z.object({
  id: z.string().min(1),
  account: z.string().regex(/^\d+\.\d+\.\d+$/, "must look like 0.0.1234"),
  serial: z.number().int().positive(),
  role: z.string().min(1),
  status: z.enum(["alive", "bankrupt"]),
  bid: z.number().int().nonnegative().nullable(),
  generation: z.number().int().nonnegative(),
  parent: z.string().min(1).nullable(),
  method: z.enum(["seed", "mutate", "amend"]),
  genomeHash: z.string().regex(/^[0-9a-f]{64}$/, "must be a SHA-256 hex digest"),
}) satisfies z.ZodType<MindRecord>;

/** Every mind in a run's registry file (`runs/<run>/registry.json`), checked. */
export function readRegistryFile(path: string): MindRecord[] {
  let records: MindRecord[];
  try {
    records = z.array(mindRecordSchema).parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    throw new Error(`Cannot read a valid population from ${path}`);
  }
  if (new Set(records.map((r) => r.id)).size !== records.length) throw new Error(`Duplicate mind ID in ${path}`);
  return records;
}

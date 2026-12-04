import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EnsDeployment } from "./deployment";

/**
 * A run's note of where its minds are named: written in the run's folder when the run opens its ENS
 * registry, and published with the run so the dashboard can show and resolve each mind's name.
 */

export const RUN_ENS_FILE = "ens.json";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const runEnsSchema = z.object({
  chain: z.literal("sepolia"),
  parent: z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+eth$/),
  registry: address,
  resolver: address,
});
export type RunEns = z.infer<typeof runEnsSchema>;

export function writeRunEns(dir: string, deployment: EnsDeployment): void {
  const note: RunEns = { chain: "sepolia", parent: deployment.parent, registry: deployment.registry, resolver: deployment.resolver };
  // A fresh run opens ENS before its first state file, so its folder may not exist yet.
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, RUN_ENS_FILE), `${JSON.stringify(note, null, 2)}\n`);
}

/** The run's note, or null for a run played without ENS. A note that does not parse is an error. */
export function readRunEns(dir: string): RunEns | null {
  const path = join(dir, RUN_ENS_FILE);
  if (!existsSync(path)) return null;
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`${path} is not a readable ENS note: not JSON`);
  }
  const parsed = runEnsSchema.safeParse(value);
  if (!parsed.success) throw new Error(`${path} is not a readable ENS note`);
  return parsed.data;
}

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import type { Network } from "./client";

/**
 * The public IDs of what this project created on a network: `deployments/<network>.json`.
 * Nothing here is secret, and the file is committed so anyone can look the IDs up.
 */

const id = z.string().regex(/^\d+\.\d+\.\d+$/);

const deploymentSchema = z.object({
  network: z.enum(["testnet", "mainnet"]),
  house: id.optional(),
  desk: id.optional(),
  /** The client in guarded moves (family F): its signature runs a scheduled payment. */
  client: id.optional(),
  topics: z.object({ jobs: id.optional(), steps: id.optional(), lineage: id.optional() }).default({}),
  spikes: z.record(z.string(), z.string()).default({}),
});

export type Deployment = z.infer<typeof deploymentSchema>;

const pathFor = (network: Network): string => `deployments/${network}.json`;

export function readDeployment(network: Network): Deployment {
  const path = pathFor(network);
  if (!existsSync(path)) return deploymentSchema.parse({ network });
  return deploymentSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

export function writeDeployment(deployment: Deployment): void {
  const path = pathFor(deployment.network);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(deploymentSchema.parse(deployment), null, 2)}\n`);
}

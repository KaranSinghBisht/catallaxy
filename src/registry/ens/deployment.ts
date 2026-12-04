import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { getAddress, type Address } from "viem";
import { z } from "zod";

/**
 * What the ENS setup made, per parent name, kept in `deployments/ens-sepolia.json` so a run and
 * the dashboard can find the registry and resolver without scanning the chain.
 */

export interface EnsDeployment {
  readonly parent: string;
  /** The UserRegistry that holds the minds' labels. */
  readonly registry: Address;
  /** The writer's PermissionedResolver. */
  readonly resolver: Address;
  /** The registry's deployment block, where the scan for registrations starts. */
  readonly fromBlock: bigint;
}

export const ENS_DEPLOYMENT_FILE = "deployments/ens-sepolia.json";

const entrySchema = z.object({
  registry: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  resolver: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  fromBlock: z.string().regex(/^\d+$/),
});
const fileSchema = z.object({ network: z.literal("sepolia"), names: z.record(z.string(), entrySchema) });

type Entries = Record<string, z.infer<typeof entrySchema>>;

function readEntries(path: string): Entries {
  if (!existsSync(path)) return {};
  const parsed = fileSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`${path} is not an ENS deployment file: ${parsed.error.issues[0]?.message ?? "unknown shape"}`);
  return parsed.data.names;
}

export function readEnsDeployment(parent: string, path = ENS_DEPLOYMENT_FILE): EnsDeployment | null {
  const entry = readEntries(path)[parent];
  if (entry === undefined) return null;
  return { parent, registry: getAddress(entry.registry), resolver: getAddress(entry.resolver), fromBlock: BigInt(entry.fromBlock) };
}

export function writeEnsDeployment(deployment: EnsDeployment, path = ENS_DEPLOYMENT_FILE): void {
  const names = readEntries(path);
  names[deployment.parent] = { registry: deployment.registry, resolver: deployment.resolver, fromBlock: deployment.fromBlock.toString() };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ network: "sepolia", names }, null, 2)}\n`);
}

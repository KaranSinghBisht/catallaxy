import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { AGENT_REGISTRY } from "./erc8004";

/**
 * A run's ERC-8004 identities, `runs/<run>/identity.json`: for each mind registered, its agent id
 * and the transaction of each step done. It is written after every step, so a stopped command
 * goes on from the next one. The two steps that cannot be repeated, registering and handing over,
 * save their transaction's ID before sending it, so a command stopped in between reads what became
 * of it instead of registering the mind twice or failing on a handover already made.
 */

const transaction = z.string().min(1).nullable();

const entrySchema = z.object({
  agentId: z.string().regex(/^\d+$/).nullable(),
  /** The address the agent was given to: the mind's alias. */
  owner: z.string().regex(/^0x[0-9a-f]{40}$/).nullable(),
  register: transaction,
  /** A `register()` sent but not yet known to have gone through. */
  registerSent: transaction.default(null),
  uri: transaction,
  transfer: transaction,
  /** A transfer sent but not yet known to have gone through. */
  transferSent: transaction.default(null),
  /** The Sepolia transaction that wrote the ENSIP-25 record on the mind's name. */
  ensRecord: transaction,
});

const stateSchema = z.object({
  registry: z.string(),
  /** The account that registered the agents, as the registry knows it (its EVM address). */
  registrar: z.string().regex(/^0x[0-9a-f]{40}$/),
  agents: z.record(z.string(), entrySchema),
});

export type AgentEntry = z.infer<typeof entrySchema>;
export type IdentityState = z.infer<typeof stateSchema>;

export const IDENTITY_FILE = "identity.json";

export const emptyEntry: AgentEntry = {
  agentId: null, owner: null, register: null, registerSent: null, uri: null, transfer: null, transferSent: null, ensRecord: null,
};

function parseFile(path: string): IdentityState {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`${path} is not a readable identity file: not JSON`);
  }
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success) throw new Error(`${path} is not a readable identity file`);
  return parsed.data;
}

/** The run's identities so far, or none. Refuses a file another registrar started. */
export function readIdentity(path: string, registrar: string): IdentityState {
  const fresh: IdentityState = { registry: AGENT_REGISTRY, registrar: registrar.toLowerCase(), agents: {} };
  if (!existsSync(path)) return fresh;
  const state = parseFile(path);
  if (state.registry !== AGENT_REGISTRY) throw new Error(`${path} is for the registry ${state.registry}, not ${AGENT_REGISTRY}`);
  if (state.registrar !== fresh.registrar) throw new Error(`${path} was started by ${state.registrar}; go on with that account, which owns the agents it has not yet handed over`);
  return state;
}

export interface PublishedAgent {
  readonly agentId: string;
  readonly owner: string;
  readonly transfer: string;
  readonly ensRecord: string | null;
}

/** What the dashboard shows of a run's identities: the registry and the agents handed over. */
export interface PublishedIdentity {
  readonly registry: string;
  readonly agents: Readonly<Record<string, PublishedAgent>>;
}

/** The identities of the run in `dir` that are finished, or null if it has none. */
export function readPublishedIdentity(dir: string): PublishedIdentity | null {
  const path = join(dir, IDENTITY_FILE);
  if (!existsSync(path)) return null;
  const state = parseFile(path);
  const agents: Record<string, PublishedAgent> = {};
  for (const [id, entry] of Object.entries(state.agents)) {
    if (entry.agentId === null || entry.owner === null || entry.transfer === null) continue;
    agents[id] = { agentId: entry.agentId, owner: entry.owner, transfer: entry.transfer, ensRecord: entry.ensRecord };
  }
  return { registry: state.registry, agents };
}

/** Writes the file whole or not at all: a command killed mid-write leaves the last version. */
export function writeIdentity(path: string, state: IdentityState): void {
  mkdirSync(dirname(path), { recursive: true });
  const partial = `${path}.partial`;
  writeFileSync(partial, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(partial, path);
}

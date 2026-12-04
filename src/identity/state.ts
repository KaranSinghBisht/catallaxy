import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { AGENT_REGISTRY } from "./erc8004";

/**
 * A run's ERC-8004 identities, `runs/<run>/identity.json`: for each mind registered, its agent id
 * and the transaction of each step done. It is written after every step, so a stopped command
 * goes on from the next one and never registers a mind twice.
 */

const transaction = z.string().min(1).nullable();

const entrySchema = z.object({
  agentId: z.string().regex(/^\d+$/).nullable(),
  /** The address the agent was given to: the mind's alias. */
  owner: z.string().regex(/^0x[0-9a-f]{40}$/).nullable(),
  register: transaction,
  uri: transaction,
  transfer: transaction,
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

export const emptyEntry: AgentEntry = { agentId: null, owner: null, register: null, uri: null, transfer: null, ensRecord: null };

/** The run's identities so far, or none. Refuses a file another registrar started. */
export function readIdentity(path: string, registrar: string): IdentityState {
  const fresh: IdentityState = { registry: AGENT_REGISTRY, registrar: registrar.toLowerCase(), agents: {} };
  if (!existsSync(path)) return fresh;
  const parsed = stateSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`${path} is not a readable identity file`);
  const state = parsed.data;
  if (state.registry !== AGENT_REGISTRY) throw new Error(`${path} is for the registry ${state.registry}, not ${AGENT_REGISTRY}`);
  if (state.registrar !== fresh.registrar) throw new Error(`${path} was started by ${state.registrar}; go on with that account, which owns the agents it has not yet handed over`);
  return state;
}

export function writeIdentity(path: string, state: IdentityState): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`);
}

import type { Hex } from "../chain/evm";
import type { MindRecord } from "../engine/ports";
import { fullName, labelFor } from "../registry/ens/names";
import { agentRegistrationKey } from "./ensip25";
import { agentUri, registrationFile, type AgentMind } from "./erc8004";
import { emptyEntry, type AgentEntry, type IdentityState } from "./state";

/**
 * Gives a run's living minds their ERC-8004 identities, after the run: each is registered, given its
 * registration file and handed to the mind's own address, and, if the run named its minds on ENS,
 * its name gets the ENSIP-25 record that confirms the entry. Each step is saved before the next,
 * so the work can stop anywhere and go on later.
 */

export interface AgentRegistryPort {
  register(): Promise<{ readonly agentId: bigint; readonly transactionId: string }>;
  setUri(agentId: bigint, uri: string): Promise<string>;
  transfer(agentId: bigint, to: Hex): Promise<string>;
}

export interface IdentityPorts {
  readonly registry: AgentRegistryPort;
  /** The EVM address a mind's account acts as: its alias. */
  addressOf(account: string): Promise<Hex>;
  /** Writes a text record on an ENS name and returns the transaction; null when ENS is left alone. */
  readonly writeText: ((name: string, key: string, value: string) => Promise<string>) | null;
  save(state: IdentityState): void;
}

export function agentMind(record: MindRecord, run: string, ensParent: string | null): AgentMind {
  const ens = ensParent === null ? null : fullName(labelFor(record.id), ensParent);
  return { id: record.id, run, role: record.role, generation: record.generation, account: record.account, alive: record.status === "alive", ens };
}

/** Whether a mind needs no more steps: handed over, and its ENS record written if that is wanted. */
export function isDone(entry: AgentEntry | undefined, withEns: boolean): boolean {
  return entry !== undefined && entry.transfer !== null && (!withEns || entry.ensRecord !== null);
}

/** The living minds with steps left, oldest first, at most `limit` of them. */
export function minds(records: readonly MindRecord[], state: IdentityState, withEns: boolean, limit: number | null): MindRecord[] {
  const left = records.filter((record) => record.status === "alive" && !isDone(state.agents[record.id], withEns)).sort((a, b) => a.serial - b.serial);
  return limit === null ? left : left.slice(0, limit);
}

/** The steps a mind has left, in order. */
export function stepsLeft(entry: AgentEntry | undefined, withEns: boolean): string[] {
  const current = entry ?? emptyEntry;
  const steps: string[] = [];
  if (current.agentId === null) steps.push("register");
  if (current.uri === null) steps.push("set its URI");
  if (current.transfer === null) steps.push("hand it over");
  if (withEns && current.ensRecord === null) steps.push("ENSIP-25 record");
  return steps;
}

/** Does a mind's remaining steps, saving after each; returns the state with them done. */
export async function finishMind(mind: AgentMind, start: IdentityState, ports: IdentityPorts): Promise<IdentityState> {
  let state = start;
  let entry: AgentEntry = state.agents[mind.id] ?? emptyEntry;
  const commit = (next: AgentEntry): void => {
    entry = next;
    state = { ...state, agents: { ...state.agents, [mind.id]: next } };
    ports.save(state);
  };
  if (entry.agentId === null) {
    const registered = await ports.registry.register();
    commit({ ...entry, agentId: registered.agentId.toString(), register: registered.transactionId });
  }
  const agentId = BigInt(entry.agentId ?? "0");
  if (entry.uri === null) commit({ ...entry, uri: await ports.registry.setUri(agentId, agentUri(registrationFile(mind, Number(agentId)))) });
  if (entry.transfer === null) {
    const owner = (await ports.addressOf(mind.account)).toLowerCase() as Hex;
    commit({ ...entry, owner, transfer: await ports.registry.transfer(agentId, owner) });
  }
  if (ports.writeText !== null && mind.ens !== null && entry.ensRecord === null) {
    commit({ ...entry, ensRecord: await ports.writeText(mind.ens, agentRegistrationKey(agentId), "1") });
  }
  return state;
}

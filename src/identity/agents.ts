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
 *
 * The mind's address is checked before anything is paid. Registering and handing over cannot be
 * repeated, so each saves its transaction's ID before sending; a later start reads what became of
 * it from the network instead of sending again. Setting the URI and writing the ENS record can be
 * repeated safely, so they are simply sent again if their result was not saved.
 */

export interface AgentRegistryPort {
  /** A new transaction ID for the registrar, saved before the transaction is sent. */
  newTransaction(): string;
  /** Sends `register()` under that ID and returns the new agent's id. */
  register(transactionId: string): Promise<bigint>;
  /** The agent a `register()` sent earlier created; null if it failed or never reached the network. */
  registered(transactionId: string): Promise<bigint | null>;
  setUri(agentId: bigint, uri: string): Promise<string>;
  /** The agent's current owner, or null if the registry does not show the agent. */
  ownerOf(agentId: bigint): Promise<Hex | null>;
  /** Sends the transfer to `to` under that ID and returns the ID. */
  transfer(agentId: bigint, to: Hex, transactionId: string): Promise<string>;
  /** Whether a transfer sent earlier went through. */
  transferred(transactionId: string): Promise<boolean>;
}

export interface IdentityPorts {
  readonly registry: AgentRegistryPort;
  /** The registrar's own address: the agent's owner until it is handed over. */
  readonly registrar: Hex;
  /** The address the mind's account acts as (its alias), checked to be that mind's. Throws if it is not. */
  ownerFor(mind: AgentMind): Promise<Hex>;
  /** Writes a text record on an ENS name and returns the transaction; null when ENS is left alone. */
  readonly writeText: ((name: string, key: string, value: string) => Promise<string>) | null;
  save(state: IdentityState): void;
}

export function agentMind(record: MindRecord, run: string, ensParent: string | null): AgentMind {
  const ens = ensParent === null ? null : fullName(labelFor(record.id), ensParent);
  return { id: record.id, serial: record.serial, run, role: record.role, generation: record.generation, account: record.account, alive: record.status === "alive", ens };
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
  if (current.agentId === null) steps.push(current.registerSent === null ? "register" : "check the register sent earlier");
  if (current.uri === null) steps.push("set its URI");
  if (current.transfer === null) steps.push(current.transferSent === null ? "hand it over" : "check the handover sent earlier");
  if (withEns && current.ensRecord === null) steps.push("ENSIP-25 record");
  return steps;
}

/** One mind's entry, saved to the run's file at every change. */
class Progress {
  constructor(
    private state: IdentityState,
    readonly mindId: string,
    private readonly save: (state: IdentityState) => void,
  ) {}

  get entry(): AgentEntry {
    return this.state.agents[this.mindId] ?? emptyEntry;
  }

  get result(): IdentityState {
    return this.state;
  }

  commit(change: Partial<AgentEntry>): void {
    this.state = { ...this.state, agents: { ...this.state.agents, [this.mindId]: { ...this.entry, ...change } } };
    this.save(this.state);
  }
}

async function register(progress: Progress, registry: AgentRegistryPort): Promise<bigint> {
  const sent = progress.entry.registerSent;
  const earlier = sent === null ? null : await registry.registered(sent);
  if (sent !== null && earlier !== null) {
    progress.commit({ agentId: earlier.toString(), register: sent, registerSent: null });
    return earlier;
  }
  const transactionId = registry.newTransaction();
  progress.commit({ registerSent: transactionId });
  const agentId = await registry.register(transactionId);
  progress.commit({ agentId: agentId.toString(), register: transactionId, registerSent: null });
  return agentId;
}

async function handOver(progress: Progress, ports: IdentityPorts, agentId: bigint, owner: Hex): Promise<void> {
  const { registry } = ports;
  const sent = progress.entry.transferSent;
  if (sent !== null && (await registry.transferred(sent))) {
    progress.commit({ transfer: sent, transferSent: null });
    return;
  }
  const holder = (await registry.ownerOf(agentId))?.toLowerCase() ?? null;
  if (holder !== ports.registrar.toLowerCase()) {
    throw new Error(`agent ${agentId} is held by ${holder ?? "nobody"}, not by the registrar, and no handover of it to ${progress.mindId} is recorded`);
  }
  const transactionId = registry.newTransaction();
  progress.commit({ transferSent: transactionId });
  progress.commit({ transfer: await registry.transfer(agentId, owner, transactionId), transferSent: null });
}

/** The mind's own address, checked before anything is paid, and the same as when its entry was started. */
async function checkedOwner(progress: Progress, ports: IdentityPorts, mind: AgentMind): Promise<Hex> {
  const owner = (await ports.ownerFor(mind)).toLowerCase() as Hex;
  const saved = progress.entry.owner;
  if (saved !== null && saved !== owner) throw new Error(`${mind.id}'s address is now ${owner}, but its entry was started for ${saved}`);
  if (saved === null) progress.commit({ owner });
  return owner;
}

/** Does a mind's remaining steps, saving after each; returns the state with them done. */
export async function finishMind(mind: AgentMind, start: IdentityState, ports: IdentityPorts): Promise<IdentityState> {
  const progress = new Progress(start, mind.id, ports.save);
  const owner = progress.entry.transfer === null ? await checkedOwner(progress, ports, mind) : null;
  const agentId = progress.entry.agentId === null ? await register(progress, ports.registry) : BigInt(progress.entry.agentId);
  if (progress.entry.uri === null) progress.commit({ uri: await ports.registry.setUri(agentId, agentUri(registrationFile(mind, Number(agentId)))) });
  if (owner !== null) await handOver(progress, ports, agentId, owner);
  if (ports.writeText !== null && mind.ens !== null && progress.entry.ensRecord === null) {
    progress.commit({ ensRecord: await ports.writeText(mind.ens, agentRegistrationKey(agentId), "1") });
  }
  return progress.result;
}

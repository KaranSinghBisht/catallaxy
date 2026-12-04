import {
  bankruptcyBirth,
  canAddMind,
  minPopulationBirth,
  newborn,
  periodicBirth,
  periodicBirthsDue,
  roleRefills,
  type BirthOrder,
} from "../engine/births";
import type { EngineConfig } from "../engine/config";
import { closeAccount, openAccount } from "../engine/ledger";
import type { Rng } from "../engine/rng";
import type { Ledger, Mind, MindId } from "../engine/types";
import type { JobBook } from "./findings";
import type { BirthMsg, LineageMsg } from "./messages";

/**
 * Deaths and births after a job, from the lineage topic. Deaths are the replay's own (it finds
 * the bankrupt minds itself) and are checked against the death messages. Births are taken from the
 * birth messages, because the engine's draws use a seed that is not public, and each is checked
 * against the engine's own rule for that kind of birth: who may be the parent, when, and how many.
 */

export class LineageQueue {
  private index = 0;
  constructor(private readonly items: readonly LineageMsg[]) {}

  peek(): LineageMsg | undefined {
    return this.items[this.index];
  }

  take(): void {
    this.index += 1;
  }

  rest(): readonly LineageMsg[] {
    return this.items.slice(this.index);
  }
}

/** One job's population while its deaths and births are replayed. */
export interface Cohort {
  pop: { readonly minds: readonly Mind[]; readonly ledger: Ledger; readonly nextSerial: number };
  /** This job's dead, in the order they died. */
  readonly dead: Mind[];
  /** Every mind there has been, for finding a parent. */
  readonly known: Map<MindId, Mind>;
  readonly accounts: Map<MindId, string>;
  readonly births: { mind: MindId; reason: string }[];
  readonly deaths: { mind: MindId; cause: "job" | "rent" }[];
  readonly config: EngineConfig;
  readonly initialRoles: readonly string[];
  readonly queue: LineageQueue;
  readonly book: JobBook;
}

/** An Rng whose one draw is `value`: it makes the engine's choice take a given branch. */
const draw = (value: number): Rng => ({ next: () => value });

function expectDeath(c: Cohort, id: MindId, cause: "job" | "rent"): void {
  const next = c.queue.peek();
  if (next?.t !== "death") {
    c.book.mismatch(`${id} goes bankrupt (${cause}) in the replay, but the lineage topic has no death message for it`);
    return;
  }
  c.queue.take();
  if (next.id !== id || next.why !== cause) c.book.mismatch(`lineage #${next.seq} records the death of ${next.id} (${next.why}); the replay has ${id} (${cause})`);
}

/** As `bury` in lifecycle.ts: the account is closed and what it holds goes to the house. */
export function bury(c: Cohort, bankrupts: readonly Mind[], cause: "job" | "rent"): void {
  for (const mind of bankrupts) {
    expectDeath(c, mind.id, cause);
    c.pop = { ...c.pop, ledger: closeAccount(c.pop.ledger, mind.id), minds: c.pop.minds.filter((other) => other.id !== mind.id) };
    c.dead.push(mind);
    c.deaths.push({ mind: mind.id, cause });
  }
}

/** Adds the newborn as `bear` does, after comparing it with the engine's `newborn` for this order. */
function applyBirth(c: Cohort, msg: BirthMsg, order: BirthOrder): void {
  if (order.reason !== "role_refill" && !canAddMind(c.pop.minds.length, c.config)) {
    c.book.mismatch(`${msg.id} is born with the population at its cap of ${c.config.maxPopulation}`);
  }
  if (c.known.has(msg.id)) {
    c.book.mismatch(`lineage #${msg.seq}: ${msg.id} is born a second time`);
    return;
  }
  const expected = newborn(order, msg.h, c.pop.nextSerial);
  const published = { id: msg.id, serial: msg.n, role: msg.r, generation: msg.g, method: msg.how };
  for (const [field, value] of Object.entries(published)) {
    const rule = expected[field as keyof typeof published];
    if (value !== rule) c.book.mismatch(`lineage #${msg.seq}: ${msg.id}'s ${field} is ${String(value)}; the engine gives ${String(rule)}`);
  }
  const mind: Mind = { ...expected, id: msg.id, serial: msg.n };
  c.pop = { minds: [...c.pop.minds, mind], ledger: openAccount(c.pop.ledger, mind.id, c.config.initialWealth), nextSerial: c.pop.nextSerial + 1 };
  c.known.set(mind.id, mind);
  c.accounts.set(mind.id, msg.a);
  c.births.push({ mind: mind.id, reason: order.reason });
}

/** As `removeBankrupts`' refills: a protected role with nobody left is re-created at once from one of its bankrupt minds. */
export function refill(c: Cohort, bankrupts: readonly Mind[]): void {
  for (const order of roleRefills(bankrupts, c.pop.minds, c.initialRoles, c.config, draw(0))) {
    const role = order.source.role;
    const next = c.queue.peek();
    if (next?.t !== "birth" || next.why !== "role_refill") {
      c.book.mismatch(`role ${role} died out; the replay expects a refill birth, and the lineage topic has none here`);
      continue;
    }
    c.queue.take();
    const candidates = bankrupts.filter((mind) => mind.role === role);
    const source = candidates.find((mind) => mind.id === next.by);
    if (source === undefined) c.book.mismatch(`lineage #${next.seq}: the refill of ${role} names ${String(next.by)} as its parent; it must be one of ${candidates.map((mind) => mind.id).join(", ")}`);
    applyBirth(c, next, { method: "amend", source: source ?? order.source, reason: "role_refill" });
  }
}

const PHASES = ["bankruptcy", "periodic", "min_population"] as const;
type Phase = (typeof PHASES)[number];

interface Draws {
  /** The next bankrupt mind whose draw has not been used. */
  pointer: number;
  phase: number;
  periodic: number;
}

/** The order the engine's own rule gives for a birth of this kind and method, or null if it gives none. */
function engineOrder(c: Cohort, msg: BirthMsg, why: Phase, source: Mind, draws: Draws): BirthOrder | null {
  const { minds, ledger } = c.pop;
  const mutate = msg.how === "mutate";
  if (why === "min_population") return minPopulationBirth(minds, ledger, c.config);
  if (why === "periodic") {
    const value = mutate ? 0 : c.config.pPeriodicMutate;
    return value < 1 ? periodicBirth(minds, ledger, c.config, draw(value)) : null;
  }
  const at = mutate ? draws.pointer : c.dead.findIndex((mind, index) => index >= draws.pointer && mind.id === source.id);
  const bankrupt = c.dead[at];
  if (bankrupt === undefined) return null;
  draws.pointer = at + 1;
  return bankruptcyBirth(bankrupt, minds, ledger, c.config, draw(mutate ? 0 : c.config.pMutateOnBankruptcy));
}

function checkTiming(c: Cohort, msg: BirthMsg, why: Phase, draws: Draws, jobNumber: number): void {
  const phase = PHASES.indexOf(why);
  if (phase < draws.phase) c.book.mismatch(`lineage #${msg.seq}: a ${why} birth after a ${PHASES[draws.phase] ?? "later"} birth; the engine bears them in the order ${PHASES.join(", ")}`);
  draws.phase = Math.max(draws.phase, phase);
  if (why !== "periodic") return;
  draws.periodic += 1;
  if (!periodicBirthsDue(jobNumber, c.config)) c.book.mismatch(`lineage #${msg.seq}: a periodic birth after job ${jobNumber}; they are due after every ${c.config.birthInterval}th job`);
  if (draws.periodic > c.config.birthsPerInterval) c.book.mismatch(`lineage #${msg.seq}: more than ${c.config.birthsPerInterval} periodic births`);
}

/** One birth of the end-of-job round, checked and, if its parent is known, added. */
function roundBirth(c: Cohort, msg: BirthMsg, draws: Draws, jobNumber: number): void {
  const why = PHASES.find((phase) => phase === msg.why);
  const source = c.known.get(msg.by ?? "");
  if (why === undefined || msg.how === "seed" || source === undefined) {
    c.book.mismatch(`lineage #${msg.seq}: ${msg.id} (${msg.how}, for ${msg.why}, parent ${String(msg.by)}) is not a birth the engine makes here`);
    return;
  }
  checkTiming(c, msg, why, draws, jobNumber);
  const order = engineOrder(c, msg, why, source, draws);
  if (order === null || order.method !== msg.how || order.source.id !== source.id) {
    const rule = order === null ? "no such birth" : `a ${order.method} child of ${order.source.id}`;
    c.book.mismatch(`lineage #${msg.seq}: ${msg.id} is a ${msg.how} child of ${source.id} for ${why}; the engine's rule gives ${rule}`);
  }
  applyBirth(c, msg, { method: msg.how, source, reason: why });
}

/** As `birthRound`: one draw per bankruptcy, then the periodic births, then top-ups to the minimum population. */
export function birthRound(c: Cohort, jobNumber: number): void {
  const draws: Draws = { pointer: 0, phase: 0, periodic: 0 };
  for (let next = c.queue.peek(); next?.t === "birth"; next = c.queue.peek()) {
    c.queue.take();
    roundBirth(c, next, draws, jobNumber);
  }
  const room = canAddMind(c.pop.minds.length, c.config);
  if (periodicBirthsDue(jobNumber, c.config) && draws.periodic < c.config.birthsPerInterval && room) {
    c.book.note(`${draws.periodic} of ${c.config.birthsPerInterval} periodic births happened (the engine skips one when the model fails)`);
  }
  if (room && c.pop.minds.length < c.config.minPopulation) c.book.note(`the population stays below its minimum of ${c.config.minPopulation}`);
}

import { newbornId } from "../engine/births";
import type { EngineConfig } from "../engine/config";
import { newLedger, openAccount } from "../engine/ledger";
import type { Ledger, Mind, MindId } from "../engine/types";
import type { Findings } from "./findings";
import type { BirthMsg, FoundMsg, RunMessages } from "./messages";

/** The replay's population and where it starts: the founders, from the founding message and their births. */

export interface ReplayState {
  readonly minds: readonly Mind[];
  readonly dead: readonly Mind[];
  readonly ledger: Ledger;
  /** Training jobs replayed so far. */
  readonly jobsRun: number;
  readonly nextSerial: number;
  readonly initialRoles: readonly string[];
  /** Every mind's account on the chain, living or dead, from its birth message. */
  readonly accounts: ReadonlyMap<MindId, string>;
}

export interface Founded {
  readonly state: ReplayState;
  readonly config: EngineConfig;
  /** Where the config came from. */
  readonly configFrom: "founding message" | "repo defaults";
  /** The house's float at founding, when the founding message gives it; else the replay counts the house from 0. */
  readonly houseFloat: number | null;
}

/** The founding message that applies: the last one before the first job's result. */
function foundingOf(messages: RunMessages, findings: Findings): FoundMsg | null {
  const firstResult = messages.jobs.findIndex((message) => message.t === "result");
  const before = firstResult === -1 ? messages.jobs : messages.jobs.slice(0, firstResult);
  const found = before.filter((message): message is FoundMsg => message.t === "found");
  if (found.length > 1) findings.note(null, `${found.length} founding messages (a founding that was restarted); the last one is used`);
  if (messages.jobs.slice(before.length).some((message) => message.t === "found")) {
    findings.mismatch(null, "a founding message after the first job's result");
  }
  return found.at(-1) ?? null;
}

/** The founders' births, once each; a founding that was restarted announces some twice. */
function seedBirths(messages: RunMessages, findings: Findings): BirthMsg[] {
  const byId = new Map<MindId, BirthMsg>();
  for (const message of messages.lineage) {
    if (message.t !== "birth" || message.how !== "seed") continue;
    if (byId.has(message.id)) findings.note(null, `founder ${message.id} was announced more than once; the last announcement is used`);
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.n - b.n);
}

function founder(birth: BirthMsg, index: number, found: FoundMsg | null, findings: Findings): Mind {
  const serial = index + 1;
  if (birth.n !== serial || birth.id !== newbornId(serial)) findings.mismatch(null, `founder ${birth.id} has serial ${birth.n}; founders are numbered m01, m02, … from 1`);
  if (birth.g !== 0 || birth.by !== null || birth.why !== "seed" || birth.j !== null) findings.mismatch(null, `founder ${birth.id}'s birth message is not a founder's`);
  return {
    id: birth.id,
    serial: birth.n,
    role: birth.r,
    // The prompt itself is not public; its hash stands in for it.
    genome: birth.h,
    bid: found === null ? null : (found.b?.[index] ?? found.bids[birth.id] ?? null),
    generation: 0,
    parent: null,
    method: "seed",
    // Without a founding message: the repo's founders (src/run/assemble.ts) make the reporters terminal.
    terminal: found === null ? birth.r === "reporter" : found.term.includes(birth.id),
  };
}

/** The population before the first job, as `foundEconomy` made it. */
export function foundRun(messages: RunMessages, defaults: EngineConfig, findings: Findings): Founded {
  const found = foundingOf(messages, findings);
  const config = found?.cfg ?? defaults;
  if (found === null) {
    findings.note(null, "this run has no founding message (it predates them): the replay uses the repo's default config, and takes the reporters to be the founders that close jobs");
  }
  const births = seedBirths(messages, findings);
  if (births.length === 0) findings.mismatch(null, "no founders' births on the lineage topic");
  if (found !== null && found.seeds !== births.length) findings.mismatch(null, `the founding message names ${found.seeds} founders; the lineage topic announces ${births.length}`);
  if (found?.b !== undefined && found.b.length !== found.seeds) findings.mismatch(null, `the founding message lists ${found.b.length} bids for ${found.seeds} founders`);
  if (found?.from !== undefined) findings.note(null, `the founders copy the living minds of run ${found.from}: compare their genome hashes with that run's birth messages`);
  const minds = births.map((birth, index) => founder(birth, index, found, findings));
  const ids = new Set(minds.map((mind) => mind.id));
  const strangers = [...(found?.term ?? []), ...Object.keys(found?.bids ?? {})].filter((id) => !ids.has(id));
  if (strangers.length > 0) findings.mismatch(null, `the founding message names ${strangers.join(", ")}, who are not founders`);
  let ledger = newLedger(found?.house ?? 0);
  for (const mind of minds) ledger = openAccount(ledger, mind.id, config.initialWealth);
  const state: ReplayState = {
    minds,
    dead: [],
    ledger,
    jobsRun: 0,
    nextSerial: minds.length + 1,
    initialRoles: [...new Set(minds.map((mind) => mind.role))],
    accounts: new Map(births.map((birth) => [birth.id, birth.a])),
  };
  return { state, config, configFrom: found === null ? "repo defaults" : "founding message", houseFloat: found?.house ?? null };
}

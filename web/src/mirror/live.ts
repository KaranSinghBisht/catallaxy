import { parseMessage, type BirthMsg, type DeathMsg, type LiveMessage, type ResultMsg, type StepMsg } from "./messages";
import type { TopicPage } from "./topics";

/** What the Floor shows from the topics alone: jobs as they arrive, built up message by message. */

export type TopicName = "jobs" | "steps" | "lineage";

export interface LiveJob {
  readonly id: string;
  readonly mode: "train" | "test" | null;
  readonly family: string | null;
  readonly brief: string | null;
  /** Steps in arrival order. A job replayed after a void attempt has more than one attempt. */
  readonly attempts: readonly (readonly StepMsg[])[];
  readonly result: ResultMsg | null;
  readonly births: readonly BirthMsg[];
  readonly deaths: readonly DeathMsg[];
}

export interface LiveState {
  readonly jobs: Readonly<Record<string, LiveJob>>;
  /** Job IDs in the order they were first seen. */
  readonly order: readonly string[];
  /** Roles of the minds the lineage topic has announced. */
  readonly roles: Readonly<Record<string, string>>;
  /** The last sequence number read from each topic. */
  readonly cursors: Readonly<Record<TopicName, number>>;
  /** Messages of this run that this dashboard does not use or does not understand. */
  readonly ignored: number;
  /** Messages whose bodies were not JSON. */
  readonly undecodable: number;
}

export const emptyLive: LiveState = {
  jobs: Object.create(null),
  order: [],
  roles: Object.create(null),
  cursors: { jobs: 0, steps: 0, lineage: 0 },
  ignored: 0,
  undecodable: 0,
};

function blank(id: string): LiveJob {
  return { id, mode: null, family: null, brief: null, attempts: [], result: null, births: [], deaths: [] };
}

function withStep(job: LiveJob, step: StepMsg): LiveJob {
  const last = job.attempts.at(-1);
  const lastNumber = last?.at(-1)?.s ?? 0;
  // A step number that does not rise starts another attempt: the job was void and replayed.
  const attempts = last === undefined || step.s <= lastNumber ? [...job.attempts, [step]] : [...job.attempts.slice(0, -1), [...last, step]];
  return { ...job, mode: step.m, attempts };
}

function applyOne(job: LiveJob, message: LiveMessage): LiveJob {
  switch (message.t) {
    case "step":
      return withStep(job, message);
    case "job":
      return { ...job, brief: message.brief, family: message.f };
    case "result":
      return { ...job, result: message, mode: message.m };
    case "birth":
      return { ...job, births: [...job.births, message] };
    case "death":
      return { ...job, deaths: [...job.deaths, message] };
  }
}

/** Folds one page of a topic into the state. Messages of other runs only move the cursor. */
export function applyPage(state: LiveState, topic: TopicName, page: TopicPage, run: string): LiveState {
  const jobs: Record<string, LiveJob> = Object.assign(Object.create(null), state.jobs);
  const order = [...state.order];
  const roles: Record<string, string> = Object.assign(Object.create(null), state.roles);
  let ignored = state.ignored;
  let cursor = state.cursors[topic];
  for (const item of page.messages) {
    cursor = Math.max(cursor, item.sequence);
    const parsed = parseMessage(item.body, run);
    if (parsed.kind === "other-run" || parsed.kind === "unused") continue;
    if (parsed.kind === "ignored") {
      ignored += 1;
      continue;
    }
    const { message } = parsed;
    if (message.t === "birth") roles[message.id] = message.r;
    /** A seed birth belongs to no job. */
    const id = message.j;
    if (id === null) continue;
    const previous = Object.hasOwn(jobs, id) ? jobs[id] : undefined;
    if (previous === undefined) order.push(id);
    jobs[id] = applyOne(previous ?? blank(id), message);
  }
  return { jobs, order, roles, cursors: { ...state.cursors, [topic]: cursor }, ignored, undecodable: state.undecodable + page.undecodable };
}

/** Delay before the next poll, in milliseconds: steady while all is well, doubling to a ceiling after each failure. */
export function nextDelay(previous: number, ok: boolean, options: { steady?: number; ceiling?: number; retryAfter?: number | null } = {}): number {
  const steady = options.steady ?? 5_000;
  const ceiling = options.ceiling ?? 60_000;
  if (ok) return steady;
  const doubled = Math.min(ceiling, Math.max(steady, previous) * 2);
  return Math.min(ceiling, Math.max(doubled, options.retryAfter ?? 0));
}

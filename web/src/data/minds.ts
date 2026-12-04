import type { RunData } from "./loadRun";
import type { Mind } from "./schemas";

/** Views of a run's minds: who is alive, who they came from, how their wealth moved. */

export interface MindView {
  readonly mind: Mind;
  readonly alive: boolean;
  /** The Hedera account, from the registry file; null if the run has none. */
  readonly account: string | null;
}

/** Every mind the run knows of: living, dead, and any born in a job record the state file does not yet list. */
export function mindViews(run: Pick<RunData, "state" | "registry" | "jobs">): MindView[] {
  const accounts = new Map(run.registry.map((record) => [record.id, record.account]));
  const seen = new Map<string, MindView>();
  const add = (mind: Mind, alive: boolean): void => {
    if (!seen.has(mind.id)) seen.set(mind.id, { mind, alive, account: accounts.get(mind.id) ?? null });
  };
  for (const mind of run.state.minds) add(mind, true);
  for (const mind of run.state.dead) add(mind, false);
  const dead = new Set(run.jobs.flatMap((job) => job.record.deaths.map((death) => death.mind)));
  for (const job of run.jobs) for (const birth of job.record.births) add(birth.mind, !dead.has(birth.mind.id));
  return [...seen.values()].sort((a, b) => a.mind.serial - b.mind.serial);
}

export function childrenOf(views: readonly MindView[], id: string): MindView[] {
  return views.filter((view) => view.mind.parent === id);
}

export interface WealthPoint {
  readonly number: number;
  readonly jobId: string;
  /** Tinybars after the job and everything that followed it. */
  readonly wealth: number;
  readonly scoreBp: number;
  readonly void: boolean;
  /** Tinybars gained or lost over the job; null for the mind's first point. */
  readonly change: number | null;
}

/** The mind's wealth after each training job it was alive for. */
export function wealthHistory(jobs: RunData["jobs"], id: string): WealthPoint[] {
  const points: WealthPoint[] = [];
  let previous: number | null = null;
  for (const { record } of jobs) {
    const wealth = Object.hasOwn(record.wealth, id) ? record.wealth[id] : undefined;
    if (wealth === undefined) {
      previous = null;
      continue;
    }
    points.push({ number: record.number, jobId: record.jobId, wealth, scoreBp: record.verdict.scoreBp, void: record.void, change: previous === null ? null : wealth - previous });
    previous = wealth;
  }
  return points;
}

export interface RolePrice {
  readonly role: string;
  /** Living minds of the role, highest bid first; novices (no bid yet) last. */
  readonly alive: readonly MindView[];
  readonly dead: readonly MindView[];
  /** The highest bid among living minds, in tinybars; null if none has bid. */
  readonly goingPrice: number | null;
}

function byBid(a: MindView, b: MindView): number {
  return (b.mind.bid ?? -1) - (a.mind.bid ?? -1) || a.mind.serial - b.mind.serial;
}

/** The going price for each kind of work: the roles in the order they first appear, with their minds. */
export function rolePrices(views: readonly MindView[]): RolePrice[] {
  const roles = [...new Set(views.map((view) => view.mind.role))];
  return roles.map((role) => {
    const ofRole = views.filter((view) => view.mind.role === role);
    const alive = ofRole.filter((view) => view.alive).sort(byBid);
    const bids = alive.flatMap((view) => view.mind.bid ?? []);
    return { role, alive, dead: ofRole.filter((view) => !view.alive), goingPrice: bids.length === 0 ? null : Math.max(...bids) };
  });
}

/** A living mind's current wealth: the state file's ledger, which is at least as new as any job file. */
export function currentWealth(run: Pick<RunData, "state">, id: string): number | null {
  return Object.hasOwn(run.state.ledger, id) ? run.state.ledger[id] ?? null : null;
}

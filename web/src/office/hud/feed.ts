import { rewards } from "../timeline/flows";
import type { JobTimeline, MindId, StepTimeline } from "../timeline/types";
import { formatScore } from "../../lib/format";
import { birthReason, familyName, hbar, passed } from "./format";
import { momentRank, phaseRank, type Moment } from "./moment";

/**
 * The mind feed: what happened, in order, up to the instant shown. Each job's entries are worked out once
 * (cached by job); the current job shows only those whose moment has come, in step with the floor: the
 * minds' thoughts while they decide, bids when the paddles go up, the win at the gavel, the action as the
 * winner starts, payments at settlement.
 */

export type FeedKind = "job" | "step" | "thought" | "bid" | "win" | "action" | "memo" | "score" | "paid" | "void" | "rent" | "bankrupt" | "born";
export type FeedTone = "good" | "bad" | "gold" | "neutral" | "quiet";
/** What a mind answered when asked whether it wanted the step: an awake mind is one that said yes. */
export type Said = "yes" | "no";

export interface FeedEntry {
  /** Stable across renders, for keys. */
  readonly key: string;
  readonly kind: FeedKind;
  /** The mind it is about; null for headers, the checker and the house. */
  readonly mind: MindId | null;
  readonly text: string;
  readonly tone: FeedTone;
  /** The Hedera transaction behind it, when there is one. */
  readonly transaction: string | null;
  /** For a thought, the answer the mind gave. */
  readonly said: Said | null;
  /** Its place among entries that land together (a step's thoughts, its bids), for a staggered entrance. */
  readonly wave: number;
}

export interface Ranked {
  readonly rank: number;
  readonly entry: FeedEntry;
}

export const FEED_CAP = 60;

interface Extra {
  readonly transaction?: string | null;
  readonly said?: Said;
  readonly wave?: number;
}

const entry = (key: string, kind: FeedKind, mind: MindId | null, text: string, tone: FeedTone, extra: Extra = {}): FeedEntry => ({
  key,
  kind,
  mind,
  text,
  tone,
  transaction: extra.transaction ?? null,
  said: extra.said ?? null,
  wave: extra.wave ?? 0,
});

const payee = (paidTo: MindId | "house"): string => (paidTo === "house" ? "the house" : paidTo);

/** "Step 3 · 12 asked · 4 want it"; the terminal step asks nobody and lets only reporters bid. */
export function stepLine(step: StepTimeline): string {
  const asked = step.asked.length === 0 ? "last step: reporters only" : `${step.asked.length} asked`;
  return `Step ${step.step} · ${asked} · ${step.awake.length} want it`;
}

/**
 * The asked minds' thoughts, those that said no first, so the ones that said yes sit next to the bids that
 * follow. Within each answer, in the order the minds were asked.
 */
export function thoughtOrder(step: StepTimeline): { readonly mind: MindId; readonly text: string; readonly said: Said }[] {
  const asked = new Map(step.asked.map((mind, index) => [mind, index]));
  const awake = new Set(step.awake);
  return Object.entries(step.thoughts)
    .map(([mind, text]) => ({ mind, text, said: awake.has(mind) ? ("yes" as const) : ("no" as const) }))
    .sort(
      (a, b) =>
        Number(a.said === "yes") - Number(b.said === "yes") ||
        (asked.get(a.mind) ?? Infinity) - (asked.get(b.mind) ?? Infinity) ||
        a.mind.localeCompare(b.mind),
    );
}

function wakeEntries(job: JobTimeline, step: StepTimeline, index: number): Ranked[] {
  const base = `${job.id}-s${step.step}`;
  const rank = phaseRank(index, "wake");
  const header: Ranked = { rank, entry: entry(`${base}-step`, "step", null, stepLine(step), "neutral") };
  const thoughts = thoughtOrder(step).map(({ mind, text, said }, wave): Ranked => ({
    rank,
    entry: entry(`${base}-thought-${mind}`, "thought", mind, text, said === "yes" ? "good" : "quiet", { said, wave }),
  }));
  return [header, ...thoughts];
}

function bidEntries(job: JobTimeline, step: StepTimeline, index: number): Ranked[] {
  const base = `${job.id}-s${step.step}`;
  const bids = Object.entries(step.bids)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([mind, amount], wave): Ranked => ({
      rank: phaseRank(index, "bid"),
      entry: entry(`${base}-bid-${mind}`, "bid", mind, `bids ${hbar(amount)} HBAR`, "quiet", { wave }),
    }));
  const paying = step.paidTo === step.winner ? `keeps its bid, ${hbar(step.amount)} HBAR` : `pays ${payee(step.paidTo)} ${hbar(step.amount)} HBAR`;
  const winText = `wins step ${step.step} · ${paying}`;
  return [...bids, { rank: phaseRank(index, "bid", 1), entry: entry(`${base}-win`, "win", step.winner, winText, "gold") }];
}

/** The winner's action; a reporter's memo shows as being written, and its decision once it is filed. */
function actEntries(job: JobTimeline, step: StepTimeline, index: number): Ranked[] {
  const evidence = step.evidence;
  if (evidence === null) return [];
  const key = `${job.id}-s${step.step}`;
  const rank = phaseRank(index, "act");
  if (step.final && job.memo !== null && job.memo.author === evidence.mind) {
    return [
      { rank, entry: entry(`${key}-act`, "memo", evidence.mind, "writes the memo", "neutral") },
      { rank: phaseRank(null, "score"), entry: entry(`${key}-filed`, "memo", evidence.mind, `files the memo: ${job.memo.decision}`, "neutral") },
    ];
  }
  const text = `${evidence.role}: ${evidence.summary}${evidence.ok ? "" : " (failed)"}`;
  return [{ rank, entry: entry(`${key}-act`, "action", evidence.mind, text, evidence.ok ? "neutral" : "bad", { transaction: evidence.transaction }) }];
}

function scoreEntry(job: JobTimeline): Ranked {
  const note = job.checkerNotes[0];
  const text = `The checker scores ${formatScore(job.scoreBp)}${note === undefined ? "" : ` · ${note}`}`;
  return { rank: phaseRank(null, "score"), entry: entry(`${job.id}-score`, "score", null, text, passed(job.scoreBp) ? "good" : "bad") };
}

/**
 * A mind's line at settlement. The floor shows its reward; the Hedera transfer carries the net, which also
 * settles the bids it paid or received during the job. When the two differ the line gives both.
 */
export function settleText(net: number, reward: number): string {
  const moved = net < 0 ? `pays ${hbar(-net)} HBAR` : net === reward ? `is paid ${hbar(net)} HBAR` : `nets ${hbar(net, { sign: true })} HBAR`;
  return net === reward ? moved : `${moved} (reward ${hbar(reward)}, bids ${hbar(net - reward, { sign: true })})`;
}

function settleEntries(job: JobTimeline): Ranked[] {
  const rank = phaseRank(null, "settle");
  if (job.void) return [{ rank, entry: entry(`${job.id}-void`, "void", null, "Void: a bankruptcy undoes the job's bids", "bad") }];
  const reward = rewards(job);
  const net = new Map(job.payouts.map((payout) => [payout.mind, payout.amount]));
  const minds = [...new Set([...net.keys(), ...reward.keys()])].filter((mind) => (net.get(mind) ?? 0) !== 0 || (reward.get(mind) ?? 0) !== 0);
  const of = (mind: MindId) => ({ net: net.get(mind) ?? 0, reward: reward.get(mind) ?? 0 });
  return minds
    .sort((a, b) => of(b).net - of(a).net || of(b).reward - of(a).reward || a.localeCompare(b))
    .map((mind): Ranked => {
      const amounts = of(mind);
      const transaction = job.txOf?.settle[mind] ?? null;
      const tone = amounts.net > 0 ? "gold" : amounts.net < 0 ? "bad" : "neutral";
      return { rank, entry: entry(`${job.id}-paid-${mind}`, "paid", mind, settleText(amounts.net, amounts.reward), tone, { transaction }) };
    });
}

function rentEntries(job: JobTimeline): Ranked[] {
  if (job.rent.length === 0) return [];
  const total = job.rent.reduce((sum, payout) => sum - payout.amount, 0);
  const text = `The house collects ${hbar(total)} HBAR of rent from ${job.rent.length} minds`;
  const transaction = Object.values(job.txOf?.rent ?? {})[0] ?? null;
  return [{ rank: phaseRank(null, "rent"), entry: entry(`${job.id}-rent`, "rent", null, text, "neutral", { transaction }) }];
}

function lifecycleEntries(job: JobTimeline): Ranked[] {
  const rank = phaseRank(null, "lifecycle");
  const deaths = job.deaths.map((death): Ranked => {
    const text = death.cause === "rent" ? "goes bankrupt on rent day" : "goes bankrupt";
    return { rank, entry: entry(`${job.id}-dead-${death.mind}`, "bankrupt", death.mind, text, "bad") };
  });
  const births = job.births.map((birth): Ranked => {
    const origin = birth.parent === null ? "is seeded fresh" : `is born from ${birth.parent} (${birth.method})`;
    return { rank, entry: entry(`${job.id}-born-${birth.mind}`, "born", birth.mind, `${origin}, ${birthReason(birth.reason)}`, "good") };
  });
  return [...deaths, ...births];
}

const cache = new WeakMap<JobTimeline, readonly Ranked[]>();

/** Everything a job puts in the feed, in the order it happens. */
export function jobEntries(job: JobTimeline): readonly Ranked[] {
  const known = cache.get(job);
  if (known !== undefined) return known;
  const header = entry(`${job.id}-job`, "job", null, `Job ${job.index + 1} · ${job.id} · ${familyName(job.family)}`, "neutral");
  const built: Ranked[] = [
    { rank: 0, entry: header },
    ...job.steps.flatMap((step, index) => [...wakeEntries(job, step, index), ...bidEntries(job, step, index), ...actEntries(job, step, index)]),
    scoreEntry(job),
    ...settleEntries(job),
    ...rentEntries(job),
    ...lifecycleEntries(job),
  ];
  cache.set(job, built);
  return built;
}

/** The feed at a moment: the newest `cap` entries, oldest first. */
export function buildFeed(jobs: readonly JobTimeline[], moment: Moment, cap = FEED_CAP): FeedEntry[] {
  const chunks: FeedEntry[][] = [];
  let count = 0;
  for (let index = moment.jobIndex; index >= 0 && count < cap; index--) {
    const job = jobs[index];
    if (job === undefined) continue;
    const limit = index === moment.jobIndex ? momentRank(moment) : Infinity;
    const entries = jobEntries(job).flatMap((ranked) => (ranked.rank <= limit ? [ranked.entry] : []));
    chunks.push(entries);
    count += entries.length;
  }
  return chunks.reverse().flat().slice(-cap);
}

import { formatHbar, formatScore, PASS_BP } from "../../lib/format";
import { indexTimeline } from "./index";
import { locate } from "./locate";
import type { Phase } from "./now";
import { PACE } from "./pace";
import { GAVEL } from "./poses";
import type { JobTimeline, MindId, Seconds, StepTimeline, Timeline } from "./types";

/**
 * One plain sentence for what the floor shows at an instant: who is deciding, who won the step and what it
 * paid, what its tool found, what the checker said, who went bankrupt and who was born. Written for someone
 * who has never seen the mechanism, so the office can be watched without reading anything else, and the
 * video can use it as subtitles. A pure function of t, like `stateAt`, and timed to the same beats.
 */

export type Tone = "plain" | "good" | "bad";

export interface Caption {
  readonly phase: Phase;
  readonly text: string;
  readonly tone: Tone;
  /** The minds the sentence names, in the order it names them. */
  readonly minds: readonly MindId[];
}

/** What a mind of each role does when it wins a step, as the end of "m12 …". */
const DOING: Readonly<Record<string, string>> = {
  powers: "reads who can freeze, wipe or pause the token",
  holders: "counts who holds the token",
  history: "reads the pool's recent prices",
  feed: "reads the oracle's price",
  depth: "asks the pool for a quote",
  yields: "compares the yields on offer",
  swap: "makes the swap",
  liquidity: "moves liquidity in the pool",
  schedule: "works on the desk's scheduled moves",
  calc: "does the arithmetic",
  reporter: "writes the memo that ends the job",
};

const caption = (phase: Phase, text: string, minds: readonly MindId[] = [], tone: Tone = "plain"): Caption => ({ phase, text, tone, minds });

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "m35", "m35 and m40", "m35, m40 and m41", "m35, m40, m41 and 4 more". */
export function listMinds(ids: readonly MindId[], most = 3): string {
  if (ids.length <= 1) return ids[0] ?? "";
  if (ids.length <= most) return `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`;
  return `${ids.slice(0, most).join(", ")} and ${ids.length - most} more`;
}

const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);

function waking(step: StepTimeline): Caption {
  const n = step.asked.length;
  if (n === 0) return caption("wake", `Step ${step.step} is the last one allowed: only reporters may bid now, to file the memo.`);
  const who = n === 1 ? "the one mind left decides" : `all ${n} minds decide`;
  return caption("wake", `Step ${step.step}: ${who} whether the job needs their tool now.`);
}

function bidding(step: StepTimeline, decided: boolean): Caption {
  const { winner, paidTo, amount } = step;
  if (!decided) {
    const bidders = Math.max(Object.keys(step.bids).length, step.awake.length);
    const text = bidders <= 1 ? `Only ${winner} wants step ${step.step}.` : `${bidders} minds want step ${step.step} and bid for it.`;
    return caption("bid", text, bidders <= 1 ? [winner] : []);
  }
  if (amount <= 0) return caption("bid", `${winner} wins step ${step.step} with a bid of zero.`, [winner]);
  const paid = `${formatHbar(amount)} HBAR`;
  if (paidTo === winner) return caption("bid", `${winner} wins step ${step.step} too, so its bid of ${paid} stays with it.`, [winner]);
  if (paidTo === "house") return caption("bid", `${winner} wins step ${step.step} and pays its bid, ${paid}, to the house.`, [winner]);
  return caption("bid", `${winner} wins step ${step.step} and pays its bid, ${paid}, to ${paidTo}, who went before.`, [winner, paidTo]);
}

function acting(timeline: Timeline, job: JobTimeline, step: StepTimeline, shown: boolean): Caption {
  const { winner, evidence } = step;
  const role = evidence?.role ?? indexTimeline(timeline).minds.get(winner)?.role ?? "";
  if (!shown || evidence === null) return caption("act", `${winner} ${DOING[role] ?? `uses its ${role} tool`}.`, [winner]);
  if (!evidence.ok) return caption("act", `${winner}'s ${role} tool failed, so the step added nothing.`, [winner], "bad");
  if (step.final && job.memo !== null) return caption("act", `${winner} files the memo: ${job.memo.decision}.`, [winner]);
  return caption("act", sentence(`${winner} puts it on the board: ${evidence.summary}`), [winner]);
}

const ENDED: Readonly<Record<string, string>> = {
  step_limit: "No memo was filed before the step limit. ",
  nobody_awake: "Nobody wanted the next step, so the job ends without a memo. ",
};

/** What the client pays the minds that worked on the job: negative when they pay the client. */
function reward(timeline: Timeline, job: JobTimeline): { readonly total: number; readonly minds: number } {
  const rewards = indexTimeline(timeline).jobs[job.index]?.rewards ?? new Map<MindId, number>();
  let total = 0;
  for (const amount of rewards.values()) total += amount;
  return { total, minds: rewards.size };
}

function scoring(timeline: Timeline, job: JobTimeline): Caption {
  if (job.void) {
    const broke = job.deaths.filter((death) => death.cause === "job").map((death) => death.mind);
    const who = broke.length === 0 ? "A mind" : listMinds(broke);
    return caption("score", `${who} ran out of money during the job, so the job is void and every bid goes back.`, broke, "bad");
  }
  const { total } = reward(timeline, job);
  const next = total > 0 ? "The client will pay the minds that worked on it." : total < 0 ? "The minds that worked on it will pay the client." : "Nobody is paid.";
  const tone: Tone = job.scoreBp >= PASS_BP ? "good" : total < 0 ? "bad" : "plain";
  return caption("score", `${ENDED[job.endReason] ?? ""}The checker scores the job ${formatScore(job.scoreBp)}. ${next}`, [], tone);
}

function settling(timeline: Timeline, job: JobTimeline): Caption {
  if (job.void) return caption("settle", "Every bid paid in this job is handed back.");
  const { total, minds } = reward(timeline, job);
  const workers = count(minds, "mind", "minds");
  if (total > 0) return caption("settle", `The client pays ${formatHbar(total)} HBAR to the ${workers} that worked on the job.`, [], "good");
  if (total < 0) return caption("settle", `The ${workers} that worked on the job pay the client ${formatHbar(-total)} HBAR for the poor result.`, [], "bad");
  return caption("settle", "Nothing changes hands for this job.");
}

function renting(job: JobTimeline): Caption {
  const total = job.rent.reduce((sum, leg) => sum - leg.amount, 0);
  return caption("rent", `Rent is due: the house collects ${formatHbar(total)} HBAR from ${count(job.rent.length, "mind", "minds")} for their desks.`);
}

function born(job: JobTimeline): string {
  const [only] = job.births;
  if (job.births.length === 1 && only !== undefined) return only.parent === null ? `${only.mind} is born.` : `${only.mind} is born from ${only.parent}.`;
  return `${listMinds(job.births.map((birth) => birth.mind))} are born.`;
}

function changing(job: JobTimeline): Caption | null {
  const dead = job.deaths.map((death) => death.mind);
  const young = job.births.map((birth) => birth.mind);
  if (dead.length === 0 && young.length === 0) return null;
  const parts: string[] = [];
  if (dead.length > 0) parts.push(`${listMinds(dead)} ${dead.length === 1 ? "is bankrupt and leaves" : "are bankrupt and leave"} the floor.`);
  if (young.length > 0) parts.push(born(job));
  return caption("lifecycle", parts.join(" "), [...dead, ...young], young.length === 0 ? "bad" : "plain");
}

/** The sentence for the instant t, or null between jobs and for a run with no jobs. */
export function captionAt(timeline: Timeline, t: Seconds): Caption | null {
  const at = locate(timeline, t);
  if (at === null) return null;
  const { job, step, phase, progress } = at;
  switch (phase) {
    case "brief":
      return caption("brief", `Job ${job.index + 1} of ${timeline.jobs.length}: the client posts a brief on the board.`);
    case "wake":
      return step === null ? null : waking(step);
    case "bid":
      return step === null ? null : bidding(step, progress >= GAVEL);
    case "act":
      return step === null ? null : acting(timeline, job, step, t >= step.phases.act + PACE.act / 2);
    case "score":
      return scoring(timeline, job);
    case "settle":
      return settling(timeline, job);
    case "rent":
      return job.rent.length === 0 ? null : renting(job);
    case "lifecycle":
      return changing(job);
    case "gap":
      return null;
  }
}

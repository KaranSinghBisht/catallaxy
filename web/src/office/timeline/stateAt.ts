import type { CoinPlan } from "./flows";
import { indexTimeline, type JobIndex } from "./index";
import { locate, type Location } from "./locate";
import type { BoardNow, CameraShot, CoinFlight, FloorState, MindNow } from "./now";
import { PACE } from "./pace";
import { GAVEL, poseFor } from "./poses";
import type { MindId, Seconds, Timeline } from "./types";

/**
 * What is happening at instant t of the replay (./now.ts). A pure function of the timeline and t, cheap
 * enough to call every frame: the per-job work is done once by indexTimeline.
 */

/** Who is on the floor: everyone alive at the job's start, then the newborn arrive and the bankrupt leave. */
function present(at: Location, job: JobIndex): MindId[] {
  const newborn = [...job.newborn].filter((id) => !job.alive.includes(id));
  if (at.phase === "lifecycle") return [...job.alive, ...newborn];
  if (at.phase === "gap") return [...job.alive.filter((id) => !job.dying.has(id)), ...newborn];
  return [...job.alive];
}

/** Everyone's wealth at t: their wealth when the job began, plus every coin that has landed since. */
function wealthAt(job: JobIndex, t: Seconds): Map<MindId, number> {
  const wealth = new Map<MindId, number>(Object.entries(job.before));
  for (const coin of job.coins) {
    if (coin.end > t) continue;
    for (const { mind, amount } of coin.lands) wealth.set(mind, (wealth.get(mind) ?? 0) + amount);
  }
  return wealth;
}

function coinsNow(coins: readonly CoinPlan[], t: Seconds): CoinFlight[] {
  return coins
    .filter((coin) => coin.start <= t && t < coin.end)
    .map((coin) => ({ id: coin.id, from: coin.from, to: coin.to, amount: coin.amount, transaction: coin.transaction, progress: (t - coin.start) / (coin.end - coin.start) }));
}

function boardNow(at: Location, t: Seconds): BoardNow {
  const { job, phase, step } = at;
  const inStep = phase === "wake" || phase === "bid" || phase === "act";
  const winner = step !== null && ((phase === "bid" && at.progress >= GAVEL) || phase === "act") ? step.winner : null;
  const bids = step !== null && (phase === "bid" || phase === "act")
    ? Object.entries(step.bids)
        .map(([mind, amount]) => ({ mind, amount }))
        .sort((a, b) => b.amount - a.amount || (a.mind === step.winner ? -1 : b.mind === step.winner ? 1 : a.mind.localeCompare(b.mind)))
    : [];
  const evidence = job.steps.flatMap((s) => (s.evidence !== null && t >= s.phases.act + PACE.act / 2 ? [s.evidence] : []));
  const scored = t >= job.phases.score;
  return {
    jobIndex: job.index,
    jobId: job.id,
    family: job.family,
    brief: job.brief,
    phase,
    step: inStep && step !== null ? step.step : null,
    bids,
    winner,
    evidence,
    scoreBp: scored ? job.scoreBp : null,
    void: scored && job.void,
  };
}

function shotFor(at: Location): CameraShot {
  switch (at.phase) {
    case "brief":
    case "bid":
      return { kind: "board" };
    case "act":
      return at.step === null ? { kind: "wide" } : { kind: "mind", mind: at.step.winner };
    case "score":
      return { kind: "client" };
    case "lifecycle":
      return { kind: "door" };
    default:
      return { kind: "wide" };
  }
}

const EMPTY_BOARD: BoardNow = {
  jobIndex: 0, jobId: "", family: "", brief: "", phase: "gap", step: null, bids: [], winner: null, evidence: [], scoreBp: null, void: false,
};

export function stateAt(timeline: Timeline, t: Seconds): FloorState {
  const at = locate(timeline, t);
  const index = indexTimeline(timeline);
  const job = at === null ? undefined : index.jobs[at.job.index];
  if (at === null || job === undefined) return { t, minds: [], coins: [], board: EMPTY_BOARD, shot: { kind: "wide" } };
  const wealth = wealthAt(job, t);
  const spotlight = at.step !== null && (at.phase === "act" || (at.phase === "bid" && at.progress >= GAVEL)) ? at.step.winner : null;
  const order = (id: MindId): number => index.order.get(id) ?? Number.MAX_SAFE_INTEGER;
  const minds = present(at, job)
    .sort((a, b) => order(a) - order(b))
    .map((id): MindNow => ({ id, ...poseFor(id, at, job), wealth: wealth.get(id) ?? 0, spotlight: id === spotlight }));
  return { t, minds, coins: coinsNow(job.coins, t), board: boardNow(at, t), shot: shotFor(at) };
}

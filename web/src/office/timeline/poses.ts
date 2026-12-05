import type { JobIndex } from "./index";
import type { Location } from "./locate";
import type { Bubble, Pose } from "./now";
import type { MindId } from "./types";

/** A mind's pose and bubble at one instant, from where the instant falls in its job. */
export interface Posed {
  readonly pose: Pose;
  readonly progress: number;
  readonly bubble: Bubble | null;
}

/** How far through the bid part the gavel falls and the winner is known. */
export const GAVEL = 0.6;
const MEMO_CHARS = 180;
const IDLE: Posed = { pose: "idle", progress: 0, bubble: null };

const clip = (text: string): string => (text.length > MEMO_CHARS ? `${text.slice(0, MEMO_CHARS - 1)}…` : text);

function wakePose(id: MindId, at: Location): Posed {
  const step = at.step;
  if (step === null || !step.asked.includes(id)) return IDLE;
  const thought = step.thoughts[id];
  return { pose: "thinking", progress: at.progress, bubble: thought === undefined ? null : { kind: "thought", text: thought } };
}

function bidPose(id: MindId, at: Location): Posed {
  const step = at.step;
  if (step === null || !step.awake.includes(id)) return IDLE;
  const won = id === step.winner && at.progress >= GAVEL;
  return { pose: "bidding", progress: at.progress, bubble: { kind: "bid", amount: step.bids[id] ?? 0, won } };
}

function actPose(id: MindId, at: Location): Posed {
  const step = at.step;
  if (step === null || id !== step.winner) return IDLE;
  const memo = at.job.memo;
  if (step.final && memo !== null && memo.author === id) {
    return { pose: "writing", progress: at.progress, bubble: { kind: "memo", decision: memo.decision, text: clip(memo.text) } };
  }
  const evidence = step.evidence;
  const bubble: Bubble | null = evidence === null ? null : { kind: "action", text: evidence.summary, ok: evidence.ok };
  return { pose: step.final ? "writing" : "acting", progress: at.progress, bubble };
}

function scorePose(id: MindId, at: Location, job: JobIndex): Posed {
  if (at.job.void) return job.dying.has(id) ? { pose: "slumped", progress: at.progress, bubble: null } : IDLE;
  const author = at.job.memo?.author ?? at.step?.winner ?? null;
  if (id !== author) return IDLE;
  return { pose: at.job.scoreBp >= 5_000 ? "cheering" : "slumped", progress: at.progress, bubble: null };
}

function settlePose(id: MindId, at: Location, job: JobIndex): Posed {
  if (at.job.void) return job.dying.has(id) ? { pose: "slumped", progress: at.progress, bubble: null } : IDLE;
  const reward = job.rewards.get(id);
  if (reward === undefined) return IDLE;
  return { pose: reward > 0 ? "cheering" : "slumped", progress: at.progress, bubble: { kind: "paid", amount: reward } };
}

function lifecyclePose(id: MindId, at: Location, job: JobIndex): Posed {
  if (job.dying.has(id)) return { pose: "leaving", progress: at.progress, bubble: { kind: "bankrupt" } };
  const birth = at.job.births.find((born) => born.mind === id);
  if (birth !== undefined) return { pose: "arriving", progress: at.progress, bubble: { kind: "born", parent: birth.parent, method: birth.method } };
  return job.parents.has(id) ? { pose: "cheering", progress: at.progress, bubble: null } : IDLE;
}

export function poseFor(id: MindId, at: Location, job: JobIndex): Posed {
  switch (at.phase) {
    case "wake":
      return wakePose(id, at);
    case "bid":
      return bidPose(id, at);
    case "act":
      return actPose(id, at);
    case "score":
      return scorePose(id, at, job);
    case "settle":
      return settlePose(id, at, job);
    case "rent":
      return job.dying.has(id) ? { pose: "slumped", progress: at.progress, bubble: null } : IDLE;
    case "lifecycle":
      return lifecyclePose(id, at, job);
    default:
      return IDLE;
  }
}

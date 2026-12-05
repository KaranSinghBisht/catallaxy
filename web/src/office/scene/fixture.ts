import { pitOf } from "../pits";
import type { BoardNow, Bubble, CameraShot, CoinFlight, FloorState, MindNow, Phase, Pose } from "../timeline/now";
import type { MindInfo, Pit } from "../timeline/types";

/**
 * A made-up floor for tests and for looking at every pose (`#/<run>/office?fixture`): twelve minds cycling
 * through all ten poses out of step, coins always in flight, a board and a camera shot. A pure function of t,
 * like stateAt. Real runs never show "awake"; this does, so it is drawn and tested too.
 */

export const FIXTURE_ROLES = ["powers", "holders", "depth", "feed", "history", "yields", "swap", "liquidity", "schedule", "calc", "reporter", "reporter"] as const;

export const FIXTURE_POSES: readonly Pose[] = ["idle", "thinking", "awake", "bidding", "acting", "writing", "cheering", "slumped", "leaving", "arriving"];

/** Seconds each pose lasts in the fixture, and its whole loop. */
export const FIXTURE_POSE_SECONDS = 2.6;
export const FIXTURE_LOOP = FIXTURE_POSES.length * FIXTURE_POSE_SECONDS * 3;

const WEALTH = 50_000_000;
const HBAR = 100_000_000;

function fixtureMind(role: string, index: number, deskInPit: number): MindInfo {
  const id = `m${String(index + 1).padStart(2, "0")}`;
  return {
    id,
    role,
    pit: pitOf(role),
    ensName: `${id}.fixture.catallaxy.eth`,
    account: `0.0.${1_000_000 + index}`,
    agentId: null,
    generation: 0,
    parent: null,
    method: "seed",
    genome: "Act when your tool can add something the job still needs.",
    bornAfterJob: null,
    diedInJob: null,
    deathCause: null,
    desk: deskInPit,
  };
}

function buildMinds(): MindInfo[] {
  const used: Record<Pit, number> = { research: 0, execution: 0, math: 0, memo: 0 };
  return FIXTURE_ROLES.map((role, index) => {
    const pit = pitOf(role);
    const desk = used[pit];
    used[pit] = desk + 1;
    return fixtureMind(role, index, desk);
  });
}

export const FIXTURE_MINDS: readonly MindInfo[] = buildMinds();
export const FIXTURE_STARTING_WEALTH: Readonly<Record<string, number>> = Object.fromEntries(FIXTURE_MINDS.map((mind) => [mind.id, WEALTH]));

const SUMMARIES: Readonly<Record<string, string>> = {
  powers: "USDC: no freeze, wipe, pause or KYC key",
  holders: "top holder 41.20% · 6 holding 1% or more",
  depth: "pool holds 12,400 HBAR → 88,900 USDC",
  feed: "USDC: oracle vs pool -2.83%",
  history: "volume up 18% over 7 days",
  yields: "3 pools above 9% APR",
  swap: "swapped 2 HBAR → 26.4 USDC on V2",
  liquidity: "added 1 HBAR of liquidity",
  schedule: "scheduled the swap for 14:00 UTC",
  calc: "0.0221 × 12,400 = 274.04",
};

function bubbleFor(pose: Pose, mind: MindInfo, index: number): Bubble | null {
  switch (pose) {
    case "thinking":
      return index % 3 === 0 ? { kind: "thought", text: "Is the pool deep enough for this size?" } : null;
    case "bidding":
      return { kind: "bid", amount: (5 + ((index * 7) % 30)) * 1_000_000, won: index % 4 === 0 };
    case "acting":
      return { kind: "action", text: SUMMARIES[mind.role] ?? "read the tool's answer", ok: index !== 5 };
    case "writing":
      return { kind: "memo", decision: index % 2 === 0 ? "approve" : "reject", text: "No pause key, depth 12,400 HBAR and the oracle agrees within 3%: buy." };
    case "cheering":
      return { kind: "paid", amount: 0.12 * HBAR };
    case "slumped":
      return { kind: "paid", amount: -0.04 * HBAR };
    case "leaving":
      return { kind: "bankrupt" };
    case "arriving":
      return { kind: "born", parent: "m03", method: "mutate" };
    default:
      return null;
  }
}

function mindAt(mind: MindInfo, index: number, t: number): MindNow {
  const clock = t / FIXTURE_POSE_SECONDS + index * 0.83;
  const step = Math.floor(clock);
  const pose = FIXTURE_POSES[((step % FIXTURE_POSES.length) + FIXTURE_POSES.length) % FIXTURE_POSES.length] ?? "idle";
  const wealth = Math.max(0, Math.round(WEALTH + 0.3 * WEALTH * Math.sin(t / 7 + index)));
  return { id: mind.id, pose, progress: clock - step, wealth, bubble: bubbleFor(pose, mind, index), spotlight: pose === "acting" };
}

const COIN_ROUTES: readonly (readonly [string, string])[] = [["client", "m11"], ["m07", "m03"], ["m05", "house"], ["house", "m02"], ["m12", "client"]];

function coinsAt(t: number): CoinFlight[] {
  return COIN_ROUTES.map(([from, to], index) => {
    const clock = t / 1.7 + index / COIN_ROUTES.length;
    const round = Math.floor(clock);
    return {
      id: `fixture:${index}:${round}`,
      from,
      to,
      amount: (1 + index) * 12_000_000,
      progress: clock - round,
      transaction: index % 2 === 0 ? `0.0.11719025@1796430754.${String(374_947_626 + round).padStart(9, "0")}` : null,
    };
  });
}

const PHASES: readonly Phase[] = ["brief", "wake", "bid", "act", "score", "settle", "rent", "lifecycle", "gap"];
const BRIEFS = [
  "A client wants 2 HBAR put into USDC. Go ahead only if nobody can pause transfers and the pool prices it within 20% of Chainlink's feed.",
  "Swap 3 HBAR to KARATE at the best price, with at most 0.5% slippage.",
  "How many units of SAUCE can the desk sell before the price moves more than 2%?",
];

function boardAt(t: number, minds: readonly MindNow[]): BoardNow {
  const job = Math.floor(t / 30);
  const phase = PHASES[Math.floor(t / 3.3) % PHASES.length] ?? "gap";
  const bids = minds.flatMap((mind) => (mind.bubble?.kind === "bid" ? [{ mind: mind.id, amount: mind.bubble.amount }] : [])).sort((a, b) => b.amount - a.amount);
  const scored = phase === "score" || phase === "settle" || phase === "rent";
  return {
    jobIndex: job,
    jobId: `t${String(job + 1).padStart(2, "0")}`,
    family: "ABCDEFG"[job % 7] ?? "A",
    brief: BRIEFS[job % BRIEFS.length] ?? "",
    phase,
    step: phase === "wake" || phase === "bid" || phase === "act" ? 1 + (Math.floor(t / 6) % 4) : null,
    bids,
    winner: phase === "bid" || phase === "act" ? (bids[0]?.mind ?? null) : null,
    evidence: [],
    scoreBp: scored ? 8_200 : null,
    void: false,
  };
}

const SHOTS = (acting: string | null): readonly CameraShot[] => [{ kind: "wide" }, { kind: "board" }, acting === null ? { kind: "wide" } : { kind: "mind", mind: acting }, { kind: "door" }, { kind: "client" }];

/** The fixture's floor at instant t. */
export function fixtureStateAt(t: number): FloorState {
  const looped = ((t % FIXTURE_LOOP) + FIXTURE_LOOP) % FIXTURE_LOOP;
  const minds = FIXTURE_MINDS.map((mind, index) => mindAt(mind, index, looped));
  const acting = minds.find((mind) => mind.pose === "acting")?.id ?? null;
  const shot = SHOTS(acting)[Math.floor(looped / 7) % 5] ?? { kind: "wide" };
  return { t: looped, minds, coins: coinsAt(looped), board: boardAt(looped, minds), shot };
}

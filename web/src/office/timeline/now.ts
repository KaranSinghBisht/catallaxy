import type { EvidenceView, MindId, Party, Seconds } from "./types";

/**
 * What is happening at one instant of the replay: `stateAt(timeline, t)` returns it, and both the 3D floor
 * and the 2D panels draw from it, so they always agree. Everything here is a pure function of t: seeking,
 * pausing or replaying at any speed shows the same thing.
 */

export type Phase = "brief" | "wake" | "bid" | "act" | "score" | "settle" | "rent" | "lifecycle" | "gap";

/** A mind's pose, which the scene animates. `progress` (0..1) is how far into the pose it is. */
export type Pose =
  | "arriving" // a newborn walking in from the lift to its desk
  | "idle" // at its desk, not asked anything right now
  | "thinking" // asked whether to act this step
  | "awake" // said yes: wants this step
  | "bidding" // holds up its paddle with its bid
  | "acting" // won the step and is using its tool
  | "writing" // a reporter writing the memo that ends the job
  | "cheering" // just paid well
  | "slumped" // just lost money, or about to go bankrupt
  | "leaving"; // bankrupt: carrying a box to the door

export type Bubble =
  | { readonly kind: "thought"; readonly text: string }
  | { readonly kind: "bid"; readonly amount: number; readonly won: boolean }
  | { readonly kind: "action"; readonly text: string; readonly ok: boolean }
  | { readonly kind: "memo"; readonly decision: string; readonly text: string }
  | { readonly kind: "paid"; readonly amount: number }
  | { readonly kind: "bankrupt" }
  | { readonly kind: "born"; readonly parent: MindId | null; readonly method: string };

export interface MindNow {
  readonly id: MindId;
  readonly pose: Pose;
  readonly progress: number;
  /** Its wealth at this instant, moving with the coins as they land. */
  readonly wealth: number;
  readonly bubble: Bubble | null;
  /** The current step's winner. */
  readonly spotlight: boolean;
}

/** One coin, or a small stream of them, in flight between two parties. */
export interface CoinFlight {
  /** Stable across frames, for keys and instancing. */
  readonly id: string;
  readonly from: Party;
  readonly to: Party;
  readonly amount: number;
  /** 0 when it leaves, 1 when it lands. */
  readonly progress: number;
  /** The Hedera transfer it is part of, so a click can open HashScan. */
  readonly transaction: string | null;
}

export interface BoardNow {
  readonly jobIndex: number;
  readonly jobId: string;
  readonly family: string;
  readonly brief: string;
  readonly phase: Phase;
  /** The step being played, or null outside the steps. */
  readonly step: number | null;
  /** This step's bids, highest first. */
  readonly bids: readonly { readonly mind: MindId; readonly amount: number }[];
  readonly winner: MindId | null;
  /** What the job's tools have found so far. */
  readonly evidence: readonly EvidenceView[];
  /** Shown from the score phase on. */
  readonly scoreBp: number | null;
  readonly void: boolean;
}

/** Where the director would point the camera now. The user can always take over. */
export type CameraShot =
  | { readonly kind: "wide" }
  | { readonly kind: "board" }
  | { readonly kind: "mind"; readonly mind: MindId }
  | { readonly kind: "door" }
  | { readonly kind: "client" };

export interface FloorState {
  readonly t: Seconds;
  /** The minds present at this instant (arriving, at a desk, or leaving). */
  readonly minds: readonly MindNow[];
  readonly coins: readonly CoinFlight[];
  readonly board: BoardNow;
  readonly shot: CameraShot;
}

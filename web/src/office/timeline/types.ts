/**
 * The office's timeline: a published run compiled into timed jobs, steps and lifecycle events, so the 3D
 * floor and the 2D panels can show any moment of it. Built by `compileTimeline` from the run's files;
 * `stateAt` turns it into what is happening at one instant (./now.ts). Amounts are tinybars, scores basis
 * points, times replay seconds at 1× speed from the start of the first job.
 */

export type Seconds = number;
export type MindId = string;

/** Where a role sits on the floor. The scene places the pits; the panels colour by role. */
export type Pit = "research" | "execution" | "math" | "memo";

/** Who can send or receive coins besides the minds. */
export type Party = MindId | "house" | "client";

export interface MindInfo {
  readonly id: MindId;
  readonly role: string;
  readonly pit: Pit;
  /** m12.run-2.catallaxy.eth when the run's minds are named on ENS, else null. */
  readonly ensName: string | null;
  /** The mind's Hedera account, from the run's registry. */
  readonly account: string | null;
  /** Its ERC-8004 agent id on Hedera testnet, for the minds that have one. */
  readonly agentId: string | null;
  readonly generation: number;
  readonly parent: MindId | null;
  readonly method: "seed" | "mutate" | "amend";
  /** The mind's whole strategy: what it was told about when to act and what to give its tool. */
  readonly genome: string;
  /** Index into Timeline.jobs of the job after which it was born; null for a founder. */
  readonly bornAfterJob: number | null;
  /** Index of the job in which it went bankrupt (during the job, or at its rent); null if it lived. */
  readonly diedInJob: number | null;
  readonly deathCause: "job" | "rent" | null;
  /** Its desk within its pit: stable for life, and given to a newborn of the same pit once free. */
  readonly desk: number;
}

/** What the winner's tool did, in one line for a bubble and in full for a panel. */
export interface EvidenceView {
  readonly mind: MindId;
  readonly role: string;
  readonly ok: boolean;
  /** One line, worked out from the tool's output: "pool holds 12,400 HBAR", "swap sent". */
  readonly summary: string;
  readonly input: unknown;
  readonly output: string;
  /** The HashScan id of the transaction the tool sent (a swap, a schedule), if it sent one. */
  readonly transaction: string | null;
}

export interface MemoView {
  readonly author: MindId;
  /** approve | reject | report | keep | …, as the memo's decision field says. */
  readonly decision: string;
  readonly text: string;
}

/** A signed amount for one mind: positive is paid to it, negative taken from it. */
export interface Payout {
  readonly mind: MindId;
  readonly amount: number;
}

/** The start time of each part of a step. */
export interface StepPhases {
  readonly wake: Seconds;
  readonly bid: Seconds;
  readonly act: Seconds;
  readonly end: Seconds;
}

export interface StepTimeline {
  readonly step: number;
  /** Every living mind asked whether to act (the minds alive at the step, worked out from the records). */
  readonly asked: readonly MindId[];
  /** The minds that said yes. */
  readonly awake: readonly MindId[];
  /** One short thought per asked mind, for runs that record them (run-4 on); empty otherwise. */
  readonly thoughts: Readonly<Record<MindId, string>>;
  readonly bids: Readonly<Record<MindId, number>>;
  readonly winner: MindId;
  /** Who the winner paid its bid to: the previous step's winner, or the house at step 1. */
  readonly paidTo: MindId | "house";
  readonly amount: number;
  readonly evidence: EvidenceView | null;
  /** The step whose action ended the job (the reporter's memo). */
  readonly final: boolean;
  readonly phases: StepPhases;
}

/** The start time of each part of a job after its steps. A part a job doesn't have lasts no time. */
export interface JobPhases {
  readonly brief: Seconds;
  readonly score: Seconds;
  readonly settle: Seconds;
  readonly rent: Seconds;
  readonly lifecycle: Seconds;
  readonly end: Seconds;
}

export interface JobTimeline {
  readonly index: number;
  /** The job's id in the run: t12. */
  readonly id: string;
  readonly family: string;
  readonly brief: string;
  readonly steps: readonly StepTimeline[];
  readonly memo: MemoView | null;
  readonly scoreBp: number;
  /** A bankruptcy voided the job: every payment in it is undone for the survivors. */
  readonly void: boolean;
  /** final_answer | step_limit | nobody_awake */
  readonly endReason: string;
  readonly checkerNotes: readonly string[];
  /** Each mind's share of the client's reward and the bids it was paid, net, as settled on Hedera. */
  readonly payouts: readonly Payout[];
  /** Rent taken from each mind after the job (negative amounts); empty when no rent was due. */
  readonly rent: readonly Payout[];
  readonly deaths: readonly { readonly mind: MindId; readonly cause: "job" | "rent" }[];
  readonly births: readonly { readonly mind: MindId; readonly parent: MindId | null; readonly method: string; readonly reason: string }[];
  /** HashScan ids of the job's settlement and rent transfers. */
  readonly transactions: readonly string[];
  /** For each mind, the id of the transfer that settled its share and of the one that took its rent. */
  readonly txOf?: { readonly settle: Readonly<Record<MindId, string>>; readonly rent: Readonly<Record<MindId, string>> };
  /** Every living mind's wealth once the job, its rent and its births are done. */
  readonly wealthAfter: Readonly<Record<MindId, number>>;
  readonly phases: JobPhases;
}

export interface Timeline {
  readonly run: string;
  readonly network: "testnet" | "mainnet";
  /** Every mind that lived in the run, founders first, then in order of birth. */
  readonly minds: readonly MindInfo[];
  readonly jobs: readonly JobTimeline[];
  /** Each founder's wealth before the first job. */
  readonly startingWealth: Readonly<Record<MindId, number>>;
  /** How many desks each pit needs: the most minds of that pit alive at once. */
  readonly desks: Readonly<Record<Pit, number>>;
  readonly duration: Seconds;
}

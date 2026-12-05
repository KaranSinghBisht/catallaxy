import { formatHbar, formatScore } from "../../../lib/format";
import type { BoardNow, Phase } from "../../timeline/now";
import { signText } from "../text";
import { PALETTE } from "../theme";

/**
 * What the big board says at one instant, as plain strings for its 3D text. Pure, so the board's look is
 * tested without WebGL; the board component only copies these onto its signs when they change.
 */

export const PHASE_LABEL: Readonly<Record<Phase, string>> = {
  brief: "NEW JOB",
  wake: "WAKING",
  bid: "BIDDING",
  act: "ACTING",
  score: "SCORING",
  settle: "SETTLING",
  rent: "RENT DUE",
  lifecycle: "BIRTHS & EXITS",
  gap: "",
};

export const PHASE_COLOR: Readonly<Record<Phase, string>> = {
  brief: "#cfe3d8",
  wake: "#7cc4ec",
  bid: "#f2c35b",
  act: "#ff9b7a",
  score: "#a8e6c4",
  settle: "#5fd39a",
  rent: "#ef8f7a",
  lifecycle: "#c3a6f2",
  gap: PALETTE.boardMuted,
};

/** The phases shown as lamps along the board's foot, in order. */
export const PHASE_STRIP: readonly Phase[] = ["brief", "wake", "bid", "act", "score", "settle", "rent", "lifecycle"];

export interface BoardText {
  readonly key: string;
  readonly header: string;
  readonly phase: string;
  readonly phaseColor: string;
  readonly brief: string;
  readonly step: string;
  readonly winnerLine: string;
  readonly bidLines: string;
  readonly evidence: string;
  readonly score: string;
  readonly scoreColor: string;
  /** How many of PHASE_STRIP's lamps are lit. */
  readonly lit: number;
}

const BID_ROWS = 6;
const bidRow = (mind: string, amount: number): string => `${mind.padEnd(6)} ${formatHbar(amount).padStart(10)}`;

export function boardKey(board: BoardNow): string {
  return [board.jobIndex, board.phase, board.step ?? "", board.winner ?? "", board.bids.length, board.evidence.length, board.scoreBp ?? "", board.void].join("|");
}

function scoreOf(board: BoardNow): { score: string; scoreColor: string } {
  if (board.void) return { score: "VOID", scoreColor: "#ef8f7a" };
  if (board.scoreBp === null) return { score: "", scoreColor: PALETTE.boardInk };
  return { score: formatScore(board.scoreBp), scoreColor: board.scoreBp >= 5_000 ? "#5fd39a" : "#ef8f7a" };
}

export function boardText(board: BoardNow): BoardText {
  const winnerFirst = board.winner !== null && board.bids[0]?.mind === board.winner;
  const rows = board.bids.slice(0, BID_ROWS);
  const evidence = board.evidence.at(-1);
  return {
    key: boardKey(board),
    header: board.jobId === "" ? "CATALLAXY · THE FLOOR" : signText(`JOB ${board.jobId.toUpperCase()} · FAMILY ${board.family}`, 40),
    phase: PHASE_LABEL[board.phase],
    phaseColor: PHASE_COLOR[board.phase],
    brief: board.brief === "" ? "Waiting for the first job." : signText(board.brief, 230),
    step: board.step === null ? "–" : String(board.step),
    winnerLine: winnerFirst && rows[0] !== undefined ? bidRow(rows[0].mind, rows[0].amount) : "",
    bidLines: (winnerFirst ? rows.slice(1) : rows).map((row) => bidRow(row.mind, row.amount)).join("\n") || (board.phase === "bid" ? "" : "no bids yet"),
    evidence: evidence === undefined ? "" : signText(`> ${evidence.summary}`, 64),
    ...scoreOf(board),
    lit: Math.max(0, PHASE_STRIP.indexOf(board.phase) + 1),
  };
}

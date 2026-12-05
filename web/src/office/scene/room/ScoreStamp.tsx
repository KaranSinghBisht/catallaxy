import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { formatScore } from "../../../lib/format";
import type { BoardNow } from "../../timeline/now";
import { useBus } from "../bus";
import type { Layout } from "../layout";

/**
 * The checker's score, stamped big over the client's office when the job is scored and kept up while it
 * settles: green from a half up, brick below, "VOID" for a job that didn't stand.
 */

const STAMP: Keyframe[] = [
  { opacity: 0, transform: "translate(-50%, -50%) rotate(-14deg) scale(1.9)" },
  { opacity: 1, transform: "translate(-50%, -50%) rotate(-7deg) scale(0.94)", offset: 0.7 },
  { opacity: 1, transform: "translate(-50%, -50%) rotate(-7deg) scale(1)" },
];

interface StampView {
  readonly key: string;
  readonly score: string;
  readonly tone: "good" | "poor" | "void";
}

/** What the stamp shows now, or null when it is down. */
export function stampView(board: BoardNow): StampView | null {
  if (board.phase !== "score" && board.phase !== "settle") return null;
  if (board.void) return { key: `${board.jobIndex}:void`, score: "VOID", tone: "void" };
  if (board.scoreBp === null) return null;
  return { key: `${board.jobIndex}:${board.scoreBp}`, score: formatScore(board.scoreBp), tone: board.scoreBp >= 5_000 ? "good" : "poor" };
}

export function ScoreStamp({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const box = useRef<HTMLDivElement>(null);
  const value = useRef<HTMLSpanElement>(null);
  const shown = useRef("");
  useFrame(() => {
    if (box.current === null || value.current === null) return;
    const view = stampView(bus.floor.board);
    const key = view?.key ?? "";
    if (key === shown.current) return;
    shown.current = key;
    box.current.hidden = view === null;
    if (view === null) return;
    box.current.className = `score-stamp score-stamp--${view.tone}`;
    value.current.textContent = view.score;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still && typeof box.current.animate === "function") box.current.animate(STAMP, { duration: 420, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" });
  });
  const { person } = layout.anchors.client;
  return (
    <Html position={[person[0], 2.75, person[2]]} zIndexRange={[40, 31]} pointerEvents="none" wrapperClass="mind-tag">
      <div ref={box} className="score-stamp" hidden>
        <span className="score-stamp__label">SCORE</span>
        <span ref={value} className="score-stamp__value" />
      </div>
    </Html>
  );
}

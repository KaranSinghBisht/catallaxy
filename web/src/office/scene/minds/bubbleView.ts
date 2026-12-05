import { formatHbar } from "../../../lib/format";
import type { Bubble } from "../../timeline/now";

/**
 * What a bubble over a mind says, as plain strings. The scene writes them with textContent, never as HTML,
 * because thoughts, memos and tool summaries come from the minds' own output.
 */

export type BubbleTone = "plain" | "win" | "loss" | "gain" | "role" | "paper";

export interface BubbleView {
  readonly kind: Bubble["kind"];
  readonly tone: BubbleTone;
  /** A short tag before the text ("WON", "APPROVE"), or null. */
  readonly tag: string | null;
  readonly text: string;
  /** Changes whenever what is shown changes, so the DOM is touched only then. */
  readonly key: string;
}

const LIMITS = { thought: 96, action: 72, memo: 132 } as const;

/** Cuts text to `limit` characters on a word boundary where it can, with an ellipsis. */
export function clip(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const hbar = (tinybars: number, sign = false): string => `${formatHbar(tinybars, { sign })} HBAR`;

function parts(bubble: Bubble, nameOf: (id: string) => string): Omit<BubbleView, "key" | "kind"> {
  switch (bubble.kind) {
    case "thought":
      return { tone: "plain", tag: null, text: clip(bubble.text, LIMITS.thought) || "…" };
    case "bid":
      return { tone: bubble.won ? "win" : "plain", tag: bubble.won ? "WON" : "BID", text: hbar(bubble.amount) };
    case "action":
      return { tone: bubble.ok ? "role" : "loss", tag: bubble.ok ? null : "FAILED", text: clip(bubble.text, LIMITS.action) };
    case "memo":
      return { tone: "paper", tag: bubble.decision.toUpperCase(), text: clip(bubble.text, LIMITS.memo) };
    case "paid":
      return { tone: bubble.amount >= 0 ? "gain" : "loss", tag: null, text: hbar(bubble.amount, true) };
    case "bankrupt":
      return { tone: "loss", tag: null, text: "Bankrupt" };
    case "born":
      return { tone: "gain", tag: "NEW", text: bubble.parent === null ? "a founder" : `${bubble.method} of ${nameOf(bubble.parent)}` };
  }
}

export function bubbleView(bubble: Bubble, nameOf: (id: string) => string): BubbleView {
  const view = parts(bubble, nameOf);
  return { kind: bubble.kind, ...view, key: `${bubble.kind}|${view.tag ?? ""}|${view.text}` };
}

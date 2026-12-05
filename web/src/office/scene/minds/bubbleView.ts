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

/** A thought is written on at most two lines of about sixty characters; the HUD's feed has it in full. */
export const THOUGHT_CHARS = 120;
const LIMITS = { thought: THOUGHT_CHARS, action: 72, memo: 132 } as const;

/** Cuts text to `limit` characters on a word boundary where it can, with an ellipsis. */
export function clip(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const hbar = (tinybars: number, sign = false): string =>
  `${formatHbar(tinybars, { sign })} HBAR`;

function parts(
  bubble: Bubble,
  nameOf: (id: string) => string,
): Omit<BubbleView, "key" | "kind"> {
  switch (bubble.kind) {
    case "thought":
      return {
        tone: "plain",
        tag: null,
        text: clip(bubble.text, LIMITS.thought) || "…",
      };
    case "bid":
      return {
        tone: bubble.won ? "win" : "plain",
        tag: bubble.won ? "WON" : "BID",
        text: hbar(bubble.amount),
      };
    case "action":
      return {
        tone: bubble.ok ? "role" : "loss",
        tag: bubble.ok ? null : "FAILED",
        text: clip(bubble.text, LIMITS.action),
      };
    case "memo":
      return {
        tone: "paper",
        tag: bubble.decision.toUpperCase(),
        text: clip(bubble.text, LIMITS.memo),
      };
    case "paid":
      return {
        tone: bubble.amount >= 0 ? "gain" : "loss",
        tag: null,
        text: hbar(bubble.amount, true),
      };
    case "bankrupt":
      return { tone: "loss", tag: null, text: "Bankrupt" };
    case "born":
      return {
        tone: "gain",
        tag: "NEW",
        text:
          bubble.parent === null
            ? "a founder"
            : `${bubble.method} of ${nameOf(bubble.parent)}`,
      };
  }
}

/** A cheap key for a bubble's content, to compare frame to frame before building its view. */
export function bubbleKey(bubble: Bubble | null): string {
  if (bubble === null) return "";
  switch (bubble.kind) {
    case "thought":
    case "action":
      return `${bubble.kind}|${bubble.text}|${"ok" in bubble ? String(bubble.ok) : ""}`;
    case "bid":
      return `bid|${bubble.amount}|${String(bubble.won)}`;
    case "memo":
      return `memo|${bubble.decision}|${bubble.text}`;
    case "paid":
      return `paid|${bubble.amount}`;
    case "bankrupt":
      return "bankrupt";
    case "born":
      return `born|${bubble.parent ?? ""}|${bubble.method}`;
  }
}

export function bubbleView(
  bubble: Bubble,
  nameOf: (id: string) => string,
): BubbleView {
  const view = parts(bubble, nameOf);
  return {
    kind: bubble.kind,
    ...view,
    key: `${bubble.kind}|${view.tag ?? ""}|${view.text}`,
  };
}

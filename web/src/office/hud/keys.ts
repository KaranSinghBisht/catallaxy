import { SPEEDS, type Speed } from "../store";

/**
 * The office's keyboard: Space plays or pauses, ← and → go to the previous or next job, 1 to 6 set the
 * speed, H switches the clean view, C the captions, N skips to the tour's next stop, V switches the office's
 * look (../view.ts), Escape closes what is open. Pure, so the mapping can be tested.
 */

export type KeyAction =
  | { readonly kind: "toggle" }
  | { readonly kind: "previous" }
  | { readonly kind: "next" }
  | { readonly kind: "speed"; readonly speed: Speed }
  | { readonly kind: "hide" }
  | { readonly kind: "captions" }
  | { readonly kind: "skip" }
  | { readonly kind: "view" }
  | { readonly kind: "close" };

const LETTERS: Readonly<Record<string, KeyAction>> = { h: { kind: "hide" }, c: { kind: "captions" }, n: { kind: "skip" }, v: { kind: "view" } };

export interface KeyPress {
  readonly key: string;
  /** The focused element's tag, lower case. */
  readonly tag: string;
  /** A text field or contenteditable has focus: leave every key to it. */
  readonly editable: boolean;
  /** Ctrl, Meta or Alt is held: leave the key to the browser. */
  readonly modified: boolean;
}

/** Elements Space already activates; pressing it there must not also play or pause. */
const SPACE_ACTIVATES = new Set(["button", "a", "summary", "select", "input", "textarea"]);

export function keyAction(press: KeyPress): KeyAction | null {
  if (press.modified || press.editable) return null;
  switch (press.key) {
    case " ":
      return SPACE_ACTIVATES.has(press.tag) ? null : { kind: "toggle" };
    case "ArrowLeft":
      return { kind: "previous" };
    case "ArrowRight":
      return { kind: "next" };
    case "Escape":
      return { kind: "close" };
    default: {
      const letter = LETTERS[press.key.toLowerCase()];
      if (letter !== undefined) return letter;
      const speed = /^[1-6]$/.test(press.key) ? SPEEDS[Number(press.key) - 1] : undefined;
      return speed === undefined ? null : { kind: "speed", speed };
    }
  }
}

/** The key that sets each speed, for labels and aria-keyshortcuts. */
export const speedKey = (speed: Speed): string => String(SPEEDS.indexOf(speed) + 1);

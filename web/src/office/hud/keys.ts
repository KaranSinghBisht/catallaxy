import { SPEEDS, type Speed } from "../store";

/**
 * The office's keyboard: Space plays or pauses, ← and → go to the previous or next job, 1 to 6 set the
 * speed, H hides the panels, Escape closes what is open. Pure, so the mapping can be tested.
 */

export type KeyAction =
  | { readonly kind: "toggle" }
  | { readonly kind: "previous" }
  | { readonly kind: "next" }
  | { readonly kind: "speed"; readonly speed: Speed }
  | { readonly kind: "hide" }
  | { readonly kind: "close" };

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
    case "h":
    case "H":
      return { kind: "hide" };
    default: {
      const speed = /^[1-6]$/.test(press.key) ? SPEEDS[Number(press.key) - 1] : undefined;
      return speed === undefined ? null : { kind: "speed", speed };
    }
  }
}

/** The key that sets each speed, for labels and aria-keyshortcuts. */
export const speedKey = (speed: Speed): string => String(SPEEDS.indexOf(speed) + 1);

import { useEffect, type RefObject } from "react";
import { NO_INSETS, useSafeArea, type Insets } from "../safeArea";

/**
 * Tells the floor how much of each edge the panels cover (../safeArea.ts), so the camera composes its shots
 * for the empty middle. Measured from the drawn panels whenever the window, a panel or the view changes.
 */

export interface Rect {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The parts that can cover the floor, as drawn now; null when a part is not on screen. */
export interface Parts {
  readonly topBar: Rect | null;
  readonly left: Rect | null;
  readonly right: Rect | null;
  readonly scrubber: Rect | null;
  readonly caption: Rect | null;
  readonly slim: Rect | null;
}

export interface CoverState {
  /** The landing card is centred over the whole floor: nothing is reported while it is open. */
  readonly landing: boolean;
  /** The clean view: only the slim scrubber and the captions are drawn. */
  readonly hidden: boolean;
  /** A column counts only while one of its panels is open. */
  readonly leftOpen: boolean;
  readonly rightOpen: boolean;
}

/** At this width or less the panels are sheets over the floor (overlays.css), so only the bars count. */
export const PHONE_WIDTH = 760;

const present = (rects: readonly (Rect | null)[]): Rect[] => rects.filter((rect): rect is Rect => rect !== null);

/** The insets for these parts in an office drawn at `office`, each with the gap that separates it from the middle. */
export function insetsFor(office: Rect, parts: Parts, state: CoverState, gap: number): Insets {
  if (state.landing) return NO_INSETS;
  const phone = office.right - office.left <= PHONE_WIDTH;
  const tops = present(state.hidden ? [] : [parts.topBar]);
  const bottoms = present(state.hidden ? [parts.slim] : [parts.scrubber]);
  // The captions sit above the controls, except on a phone, where they float under the top bar.
  if (parts.caption !== null) (phone ? tops : bottoms).push(parts.caption);
  const columns = !state.hidden && !phone;
  const left = columns && state.leftOpen ? parts.left : null;
  const right = columns && state.rightOpen ? parts.right : null;
  const edge = (covered: number): number => (covered > 0 ? Math.round(covered + gap) : 0);
  return {
    top: edge(Math.max(0, ...tops.map((rect) => rect.bottom - office.top))),
    right: right === null ? 0 : edge(office.right - right.left),
    bottom: edge(Math.max(0, ...bottoms.map((rect) => office.bottom - rect.top))),
    left: left === null ? 0 : edge(left.right - office.left),
  };
}

const SELECTORS = { topBar: ".hud-top", left: ".hud__left", right: ".hud__right", scrubber: ".hud-scrub", caption: ".hud-caption", slim: ".hud-slim" } as const;

function rectOf(root: HTMLElement, selector: string): Rect | null {
  const found = root.querySelector(selector);
  return found === null ? null : found.getBoundingClientRect();
}

function measure(root: HTMLElement, state: CoverState): Insets {
  const parts: Parts = {
    topBar: rectOf(root, SELECTORS.topBar),
    left: rectOf(root, SELECTORS.left),
    right: rectOf(root, SELECTORS.right),
    scrubber: rectOf(root, SELECTORS.scrubber),
    caption: rectOf(root, SELECTORS.caption),
    slim: rectOf(root, SELECTORS.slim),
  };
  const gap = Number.parseFloat(getComputedStyle(root).getPropertyValue("--hud-gap"));
  return insetsFor(root.getBoundingClientRect(), parts, state, Number.isFinite(gap) ? gap : 10);
}

/** Reports the insets while mounted, and none once the panels are gone. */
export function useReportInsets(root: RefObject<HTMLElement | null>, state: CoverState): void {
  const { landing, hidden, leftOpen, rightOpen } = state;
  useEffect(() => {
    const element = root.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const report = (): void => {
      frame = 0;
      useSafeArea.getState().setInsets(measure(element, { landing, hidden, leftOpen, rightOpen }));
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(report);
    };
    const resized = new ResizeObserver(schedule);
    resized.observe(element);
    for (const selector of Object.values(SELECTORS)) {
      const part = element.querySelector(selector);
      if (part !== null) resized.observe(part);
    }
    // The captions come and go with their switch; the stage's children say when.
    const changed = new MutationObserver(schedule);
    const stage = element.querySelector(".hud__stage");
    if (stage !== null) changed.observe(stage, { childList: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      changed.disconnect();
    };
  }, [root, landing, hidden, leftOpen, rightOpen]);
  useEffect(() => () => useSafeArea.getState().setInsets(NO_INSETS), []);
}

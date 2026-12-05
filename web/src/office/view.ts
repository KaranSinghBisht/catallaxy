import { create } from "zustand";

/**
 * The office's looks. The floor is the 3D room with glass panels over it; the terminal is a trading desk's
 * screen over the same replay. Both read the same clock (./store.ts), so switching keeps the moment.
 *
 * Which one shows: the address option `ui=terminal` or `ui=floor` wins, then the viewer's last choice in
 * this browser, then the floor. The option is `ui` because `view` already picks the floor's camera.
 * A third look is one more entry in VIEWS and one more branch in OfficePage.
 */

export const VIEWS = [
  { id: "floor", label: "Floor", line: "The 3D office: minds at their desks, coins in flight." },
  { id: "terminal", label: "Terminal", line: "A trading desk's screen: blotter, book, tape and chart." },
] as const;

export type OfficeView = (typeof VIEWS)[number]["id"];

export const DEFAULT_VIEW: OfficeView = "floor";

export const isView = (value: unknown): value is OfficeView => VIEWS.some((view) => view.id === value);

/** The office's options sit in the hash's query (`#/run-3/office?ui=terminal`), or in the real query string. */
function addressParams(hash: string, search: string): URLSearchParams {
  const inHash = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  return new URLSearchParams(inHash !== "" ? inHash : search.replace(/^\?/, ""));
}

/** The look the address asks for, or null when it names none (or one that does not exist). */
export function viewInAddress(hash: string, search: string): OfficeView | null {
  const asked = addressParams(hash, search).get("ui");
  return isView(asked) ? asked : null;
}

/** The look to show: the address's, else the stored choice, else the floor. */
export function viewFrom(hash: string, search: string, stored: string | null): OfficeView {
  return viewInAddress(hash, search) ?? (isView(stored) ? stored : DEFAULT_VIEW);
}

/** The look after this one, round the list: what the V key switches to. */
export function nextView(view: OfficeView): OfficeView {
  const at = VIEWS.findIndex((candidate) => candidate.id === view);
  return VIEWS[(at + 1) % VIEWS.length]?.id ?? DEFAULT_VIEW;
}

/**
 * A query string with its `ui` option set to `view`, when it has one; otherwise unchanged. After the viewer
 * switches, an address that named a look must name the new one, or it would win again on the next read.
 */
export function searchWithView(search: string, view: OfficeView): string {
  return search.replace(/([?&])ui=[^&#]*/, `$1ui=${view}`);
}

const VIEW_KEY = "catallaxy.office.view";

/** The look chosen before in this browser. Storage that is blocked counts as no choice. */
function storedChoice(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(VIEW_KEY);
  } catch {
    return null;
  }
}

function rememberChoice(view: OfficeView): void {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage is blocked or full: the choice lasts for this visit, which is harmless.
  }
}

export interface ViewChoiceStore {
  /** The viewer's last choice, as stored: null before the first, and not checked against VIEWS. */
  readonly choice: string | null;
  choose(view: OfficeView): void;
}

export const useViewChoice = create<ViewChoiceStore>((set) => ({
  choice: storedChoice(),
  choose: (view) => {
    rememberChoice(view);
    set({ choice: view });
  },
}));

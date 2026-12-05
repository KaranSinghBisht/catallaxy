import { TINYBARS_PER_HBAR } from "../../lib/format";
import type { Party } from "../timeline/types";

/** Formatting for the terminal: fixed-width figures, so every column lines up on its decimal point. */

/** Tinybars as HBAR to four places: 21,000,000 is "0.2100", and with a sign "+0.2100" or "−0.2100". */
export function amt(tinybars: number, options: { readonly sign?: boolean } = {}): string {
  const text = (Math.abs(tinybars) / TINYBARS_PER_HBAR).toFixed(4);
  if (Number(text) === 0) return text;
  const sign = tinybars < 0 ? "−" : options.sign === true ? "+" : "";
  return `${sign}${text}`;
}

/** Replay seconds as mm:ss, two digits each, for a column of times. */
export function stamp(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/** Which way a figure moved, for its colour and its mark. */
export type Direction = "up" | "down" | "flat";

export const direction = (delta: number): Direction => (delta > 0 ? "up" : delta < 0 ? "down" : "flat");

export const MARK: Readonly<Record<Direction, string>> = { up: "▲", down: "▼", flat: "·" };

/** A party as the terminal names it: minds by id, the house and the client in capitals. */
export const partyName = (party: Party): string => (party === "house" ? "HOUSE" : party === "client" ? "CLIENT" : party);

export const isMind = (party: Party | null): party is string => party !== null && party !== "house" && party !== "client";

/** Text cut to a length with an ellipsis, for one-line cells. */
export const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text);

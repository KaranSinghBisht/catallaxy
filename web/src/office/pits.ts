import type { Pit } from "./timeline/types";

/**
 * Where each role works, and its colour. The 3D floor and the 2D panels both read these, so a mind looks
 * the same everywhere. A role not listed here works in the research pit, in grey.
 */

export const PIT_OF_ROLE: Readonly<Record<string, Pit>> = {
  powers: "research",
  holders: "research",
  history: "research",
  feed: "research",
  depth: "research",
  yields: "research",
  swap: "execution",
  liquidity: "execution",
  schedule: "execution",
  calc: "math",
  reporter: "memo",
};

export const PIT_LABEL: Readonly<Record<Pit, string>> = {
  research: "Research",
  execution: "Execution",
  math: "Math",
  memo: "Memo desk",
};

/** One colour per role, readable on the light floor and on the dark panels. */
export const ROLE_COLOR: Readonly<Record<string, string>> = {
  powers: "#4f6bed",
  holders: "#7b5ce0",
  history: "#0f9b9b",
  feed: "#2d9fd8",
  depth: "#2f8f5b",
  yields: "#d99a06",
  swap: "#f0603c",
  liquidity: "#f08c1c",
  schedule: "#d94b86",
  calc: "#64748b",
  reporter: "#1f3b70",
};

export const OTHER_ROLE_COLOR = "#8a8f98";

/** What each role's tool does, in a few words, for labels. */
export const ROLE_TOOL: Readonly<Record<string, string>> = {
  powers: "checks a token's admin keys",
  holders: "reads who holds a token",
  history: "reads a pool's history",
  feed: "reads Chainlink's price",
  depth: "reads a pool's depth",
  yields: "lists pools and their yields",
  swap: "swaps on SaucerSwap",
  liquidity: "adds and removes liquidity",
  schedule: "schedules a transaction",
  calc: "calculates",
  reporter: "writes the client's memo",
};

export const pitOf = (role: string): Pit => PIT_OF_ROLE[role] ?? "research";
export const colorOf = (role: string): string => ROLE_COLOR[role] ?? OTHER_ROLE_COLOR;

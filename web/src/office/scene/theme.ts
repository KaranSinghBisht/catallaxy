/**
 * The floor's palette: a bright miniature. Warm off-white floor, pale walls, light wood, the role colours
 * from ../pits.ts as accents, HBAR green for the house, gold for wins and brick for losses.
 */

export const PALETTE = {
  backdropTop: "#f4f2ec",
  backdropBottom: "#dfe3dc",
  floor: "#f1ebe0",
  floorGrout: "#e2d9ca",
  plinth: "#d9cfbe",
  plinthTrim: "#b9a98f",
  wall: "#f6f3ec",
  wallCut: "#d8cfbf",
  baseboard: "#e4dccd",
  wood: "#dcbf96",
  woodDark: "#b8936a",
  metal: "#e8e6e1",
  steel: "#b9bec4",
  chair: "#efebe4",
  ink: "#1b2230",
  glass: "#cfe6e8",
  screenOff: "#1f2a33",
  board: "#16211d",
  boardInk: "#f2f5f1",
  boardMuted: "#8fa79b",
  hbar: "#0b7a53",
  gold: "#e3a72f",
  goldDeep: "#b9811c",
  brick: "#b4432a",
  kraft: "#c9a26c",
  leaf: "#5f9e6e",
  leafDark: "#3f7a52",
  pot: "#e9e2d6",
  lampShade: "#f7efe0",
  windowSky: "#eaf4f6",
} as const;

/** Soft tints for each pit's rug and label, light enough to sit under the role colours. */
export const PIT_TINT = {
  research: { rug: "#dfe6f6", ink: "#5869a8", chair: "#c9d3ee" },
  execution: { rug: "#f8e3d6", ink: "#b0603e", chair: "#f2ccb7" },
  math: { rug: "#e3e7ed", ink: "#5b6777", chair: "#cfd6df" },
  memo: { rug: "#dde3ee", ink: "#2f4a7c", chair: "#c3cde0" },
} as const;

/** Mixes a hex colour toward white by `amount` (0..1). Pure; used for heads and soft accents. */
export function lighten(hex: string, amount: number): string {
  return mix(hex, "#ffffff", amount);
}

/** Mixes a hex colour toward black by `amount` (0..1). */
export function darken(hex: string, amount: number): string {
  return mix(hex, "#000000", amount);
}

function channels(hex: string): readonly [number, number, number] {
  const clean = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1];
  if (clean === undefined) return [128, 128, 128];
  const value = Number.parseInt(clean, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function mix(from: string, to: string, amount: number): string {
  const a = channels(from);
  const b = channels(to);
  const k = Math.min(Math.max(amount, 0), 1);
  const out = a.map((value, index) => Math.round(value + ((b[index] ?? value) - value) * k));
  return `#${out.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Text for the 3D signs (troika). It draws with the self-hosted IBM Plex latin files, and troika fetches any
 * glyph a font lacks from a CDN, so every string is narrowed to characters those files carry first.
 */

const SWAPS: Readonly<Record<string, string>> = {
  "→": "->",
  "←": "<-",
  "⇒": "=>",
  "≥": ">=",
  "≤": "<=",
  "≠": "!=",
  "≈": "~",
  "ℏ": "h",
  "✓": "ok",
  "✔": "ok",
  "✗": "x",
  "✘": "x",
  "−": "-",
  "\t": " ",
};

/** Printable ASCII, Latin-1 and the general punctuation Plex's latin subset covers (dashes, quotes, …, •). */
const KEEP = /[ -~ -ÿ‐-‧‰-›\n]/u;

export function safeGlyphs(text: string): string {
  let out = "";
  for (const char of text) {
    const swap = SWAPS[char];
    if (swap !== undefined) out += swap;
    else if (KEEP.test(char)) out += char;
  }
  return out;
}

/** Cuts a sign's text to `limit` characters, on a word where it can, with an ellipsis. */
export function signText(text: string, limit: number): string {
  const safe = safeGlyphs(text).replace(/[  ]+/g, " ").trim();
  if (safe.length <= limit) return safe;
  const cut = safe.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

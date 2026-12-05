import { z } from "zod";

/**
 * A mind's one-line thought at a wake-up. The `decide` tool asks for it before the decision: a strict
 * tool call writes its fields in schema order, so the decision comes after the thought. (Spike 10: a
 * memo's reasoning written before its decision lifted right decisions from 1/21 to 12/21.)
 */

/** The most characters a stored thought keeps. Strict tools reject length keywords, so the cap is applied here. */
export const MAX_THOUGHT_CHARS = 200;

/** The `decide` tool's input, thought first. */
export const decideSchema = z.object({
  thought: z.string().describe("One short sentence, at most about 20 words: what the job needs now, and whether your tool provides it."),
  act: z.boolean().describe("Whether you should act at this step."),
});

/**
 * How a reply is read. The decision is all the engine needs, so a reply whose thought is missing or not
 * text still counts as an answer; only the thought is dropped.
 */
export const decideReplySchema = z.object({ thought: z.unknown().optional(), act: z.boolean() });

const BREAKS = /[\s\p{Cc}]+/gu;

/** A thought as stored: one trimmed line of at most MAX_THOUGHT_CHARS characters, cut with "…"; null when there is none. */
export function oneLineThought(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const line = raw.replace(BREAKS, " ").trim();
  if (line === "") return null;
  // Counted in code points, so a cut never splits a character in two.
  const chars = Array.from(line);
  if (chars.length <= MAX_THOUGHT_CHARS) return line;
  return `${chars.slice(0, MAX_THOUGHT_CHARS - 1).join("").trimEnd()}…`;
}

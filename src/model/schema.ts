import { z } from "zod";

/**
 * A zod schema as the JSON Schema a strict tool accepts. Strict tools reject length, range and
 * pattern keywords, so those are dropped here; the tool itself still checks them and refuses a
 * bad input, which costs the mind its step.
 */

const UNSUPPORTED = new Set([
  "$schema",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (typeof node !== "object" || node === null) return node;
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!UNSUPPORTED.has(key)) kept[key] = strip(value);
  }
  return kept;
}

export interface StrictSchema {
  readonly type: "object";
  readonly [key: string]: unknown;
}

export function strictSchema(schema: z.ZodType): StrictSchema {
  const json = strip(z.toJSONSchema(schema)) as Record<string, unknown>;
  if (json.type !== "object" || json.additionalProperties !== false) {
    throw new Error("a tool's input must be a closed object");
  }
  return json as StrictSchema;
}

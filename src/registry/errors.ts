/**
 * One short line about an error, safe to log and to keep in the queue file. An RPC URL can hold
 * an API key, and viem puts the URL and the request body in its messages, so this keeps only the
 * summary and the name of a contract error, and removes anything that looks like a URL.
 */

const MAX_LENGTH = 300;

interface ViemLike {
  readonly shortMessage?: unknown;
  readonly cause?: unknown;
  readonly data?: { readonly errorName?: unknown };
}

function revertName(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && typeof current === "object" && current !== null; depth += 1) {
    const name = (current as ViemLike).data?.errorName;
    if (typeof name === "string") return name;
    current = (current as ViemLike).cause;
  }
  return null;
}

export function describeError(error: unknown): string {
  const short = (error as ViemLike | null)?.shortMessage;
  const base = typeof short === "string" ? short : error instanceof Error ? error.message : String(error);
  const firstLine = base.split("\n")[0] ?? "";
  const reverted = revertName(error);
  const text = reverted === null ? firstLine : `${firstLine} (${reverted})`;
  const safe = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<url>");
  return safe.length > MAX_LENGTH ? `${safe.slice(0, MAX_LENGTH)}…` : safe;
}

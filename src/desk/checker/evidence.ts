import type { Evidence } from "../../engine/ports";
import type { Memo } from "../types";

/** How the checkers judge reported findings and the evidence cited for them. */

/** Shared share of the two sets, 0–10,000. Two empty sets agree fully. */
export function overlapBp<T>(reported: ReadonlySet<T>, actual: ReadonlySet<T>): number {
  const union = new Set([...reported, ...actual]);
  if (union.size === 0) return 10_000;
  const shared = [...reported].filter((code) => actual.has(code)).length;
  return Math.floor((shared * 10_000) / union.size);
}

/** True when the item is a successful answer about this token from one of the given tools. */
export function shows(item: Evidence | undefined, roles: readonly string[], token: string): boolean {
  if (item === undefined || !item.ok || !roles.includes(item.role)) return false;
  const output: unknown = JSON.parse(item.output);
  return typeof output === "object" && output !== null && (output as { token?: unknown }).token === token;
}

/** The share of true problems for which the memo cites an evidence item that shows it, 0–10,000. */
export function citedBp<T extends string>(actual: readonly T[], memo: Memo, evidence: readonly Evidence[], token: string, sources: Readonly<Record<T, readonly string[]>>): number {
  if (actual.length === 0) return 10_000;
  const backed = actual.filter((code) => {
    const cited = memo.findings.find((finding) => finding.code === code)?.evidence ?? [];
    return cited.some((n) => shows(evidence[n - 1], sources[code], token));
  });
  return Math.floor((backed.length * 10_000) / actual.length);
}

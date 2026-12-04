import type { MindRecord } from "../../engine/ports";
import type { EnsClient } from "./client";
import { fullName } from "./names";
import { decodeMind, fieldKeysOf, type RecordLayout } from "./records";

/**
 * Restart from the chain: every name under the parent, read back into the engine's records.
 * Names whose records do not make a valid mind (a half-finished birth, a name someone added by
 * hand) are returned in `skipped` with the reason, never dropped silently.
 */

export interface SkippedName {
  readonly name: string;
  readonly reason: string;
}

export interface Population {
  /** In the order the names were first registered. */
  readonly records: readonly MindRecord[];
  readonly skipped: readonly SkippedName[];
}

export async function readPopulation(client: EnsClient, layout: RecordLayout): Promise<Population> {
  if (client.parent !== layout.parent) throw new Error(`the client is for ${client.parent} but the layout is for ${layout.parent}`);
  const records: MindRecord[] = [];
  const skipped: SkippedName[] = [];
  for (const label of await client.listLabels()) {
    const name = fullName(label, layout.parent);
    const values = await client.readRecords(name, fieldKeysOf(layout));
    const decoded = decodeMind(label, values.texts, layout);
    if (decoded.ok) records.push(decoded.record);
    else skipped.push({ name, reason: decoded.reason });
  }
  return { records, skipped };
}

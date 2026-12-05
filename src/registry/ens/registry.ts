import type { Hex } from "viem";
import type { EngineLog, MindRecord, RegistryPort } from "../../engine/ports";
import { mindRecordSchema } from "../mind-record";
import { DurableQueue, type QueueOptions } from "../queue";
import type { EnsClient } from "./client";
import { fullName, labelFor } from "./names";
import { changedValues, encodeMind, isEmpty, keysOf, type RecordLayout } from "./records";

/**
 * The engine's registry on ENS. `put` only saves the record to the run's queue file and returns;
 * the queue brings the mind's name on chain up to date in the background, in order, with retries.
 *
 * Each queued record is a whole desired state, not a diff, so sending one is safe to repeat:
 * the name is registered only if it is not yet, and only the values that differ from what the
 * resolver holds now are written (one transaction). A bankrupt mind's name is never removed;
 * its status record says "bankrupt".
 */

export interface SyncResult {
  readonly name: string;
  /** The registration's transaction, or null if the name already existed. */
  readonly registered: string | null;
  /** The keys and coin types that were written. */
  readonly changed: readonly string[];
  readonly recordsTx: string | null;
}

/**
 * The address a mind's name is registered to: the mind's own, the alias of its Hedera account, which
 * the same key controls. Without one, names are registered to the writer, as run-1's were.
 */
export type OwnerOf = (record: MindRecord) => Hex;

/** Brings one mind's name on chain up to `record`. Throws if any transaction fails. */
export async function syncMind(client: EnsClient, layout: RecordLayout, record: MindRecord, ownerOf?: OwnerOf): Promise<SyncResult> {
  const label = labelFor(record.id);
  const name = fullName(label, layout.parent);
  const registered = await client.ensureSubname(label, ownerOf === undefined ? null : ownerOf(record));
  const desired = encodeMind(record, layout);
  const current = await client.readRecords(name, keysOf(layout));
  const changes = changedValues(current, desired);
  const changed = [...Object.keys(changes.texts), ...Object.keys(changes.coins).map((coin) => `coin ${coin}`)];
  const recordsTx = isEmpty(changes) ? null : await client.writeRecords(name, changes);
  return { name, registered, changed, recordsTx };
}

export interface EnsRegistryOptions {
  readonly client: EnsClient;
  readonly layout: RecordLayout;
  /** The queue file in the run's folder, for example `runs/<run>/ens-queue.json`. */
  readonly queuePath: string;
  readonly log: EngineLog;
  readonly queue?: Partial<Pick<QueueOptions<MindRecord>, "maxAttempts" | "backoffMs" | "sleep" | "autostart">>;
  /** Who each new name is registered to; the writer when absent. */
  readonly ownerOf?: OwnerOf;
}

export class EnsRegistry implements RegistryPort {
  readonly queue: DurableQueue<MindRecord>;
  private recordsWritten = 0;

  /** Mind updates confirmed during this invocation. Idempotent no-ops send no record transaction. */
  get written(): number {
    return this.recordsWritten;
  }

  constructor(options: EnsRegistryOptions) {
    const { client, layout, log } = options;
    if (client.parent !== layout.parent) throw new Error(`the client is for ${client.parent} but the layout is for ${layout.parent}`);
    this.queue = new DurableQueue<MindRecord>({
      ...options.queue,
      path: options.queuePath,
      schema: mindRecordSchema,
      log,
      describe: (record) => ({ mind: record.id, status: record.status }),
      send: async (record) => {
        // A failure reaches the queue, which keeps only `describeError`'s safe one-line reason.
        const result = await syncMind(client, layout, record, options.ownerOf);
        if (result.recordsTx !== null) this.recordsWritten += 1;
        log.info("ens: name up to date", { mind: record.id, ...result });
      },
    });
  }

  /** Never throws and never waits for Sepolia. */
  async put(record: MindRecord): Promise<void> {
    this.queue.enqueue(record);
  }
}

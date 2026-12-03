import type { MindRecord, RegistryPort } from "../engine/ports";
import type { MindId } from "../engine/types";

/** An in-memory registry: the latest record per mind, and how many writes it took. */
export class FakeRegistry implements RegistryPort {
  readonly records = new Map<MindId, MindRecord>();
  writes = 0;

  async put(record: MindRecord): Promise<void> {
    this.records.set(record.id, record);
    this.writes += 1;
  }
}

import type { EngineLog, MindRecord, RegistryPort } from "../engine/ports";
import { describeError } from "./errors";

/**
 * Writes each record to the run's file first and then to ENS. The file is what the dashboard
 * reads and must not depend on Sepolia; a record ENS will not take is counted and logged, and
 * the job goes on.
 */
export class BothRegistry implements RegistryPort {
  private rejectedPuts = 0;

  /** These failures occurred before a record could reach the ENS queue's failed list. */
  get rejected(): number {
    return this.rejectedPuts;
  }

  constructor(private readonly file: RegistryPort, private readonly ens: RegistryPort, private readonly log: EngineLog) {}

  async put(record: MindRecord): Promise<void> {
    await this.file.put(record);
    try {
      await this.ens.put(record);
    } catch (error) {
      this.rejectedPuts += 1;
      this.log.warn("ENS could not queue the record saved to the file registry", { mind: record.id, reason: describeError(error) });
    }
  }
}

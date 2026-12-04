import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { MindRecord, RegistryPort } from "../engine/ports";

/**
 * The registry kept as a file in the run's folder: the latest public record of every mind, living
 * and dead. It stands in for the ENS registry until that is connected, and the dashboard reads it.
 */
export class FileRegistry implements RegistryPort {
  private readonly records = new Map<string, MindRecord>();

  constructor(private readonly path: string) {
    if (!existsSync(path)) return;
    const saved = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (!Array.isArray(saved)) throw new Error(`${path} is not a registry file`);
    for (const record of saved as MindRecord[]) this.records.set(record.id, record);
  }

  async put(record: MindRecord): Promise<void> {
    this.records.set(record.id, record);
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, `${JSON.stringify([...this.records.values()], null, 2)}\n`);
  }

  get(id: string): MindRecord | undefined {
    return this.records.get(id);
  }
}

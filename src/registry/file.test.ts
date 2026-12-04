import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MindRecord } from "../engine/ports";
import { FileRegistry } from "./file";

const record = (id: string, status: MindRecord["status"]): MindRecord => ({
  id,
  account: "0.0.5001",
  serial: 1,
  role: "depth",
  status,
  bid: null,
  generation: 0,
  parent: null,
  method: "seed",
  genomeHash: "ab",
});

describe("the registry kept as a file", () => {
  it("keeps the latest record per mind and reads it back after a restart", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-registry-")), "run", "registry.json");
    const first = new FileRegistry(path);
    await first.put(record("m01", "alive"));
    await first.put(record("m02", "alive"));
    await first.put(record("m01", "bankrupt"));
    const second = new FileRegistry(path);
    expect(second.get("m01")).toMatchObject({ status: "bankrupt", account: "0.0.5001" });
    expect(second.get("m02")?.status).toBe("alive");
    expect(second.get("m03")).toBeUndefined();
  });

  it("refuses a file that is not a registry", () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-registry-")), "registry.json");
    writeFileSync(path, '{"not":"a list"}');
    expect(() => new FileRegistry(path)).toThrow("not a registry file");
  });
});

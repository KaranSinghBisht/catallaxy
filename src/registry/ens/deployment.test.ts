import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readEnsDeployment, writeEnsDeployment } from "./deployment";

const file = (): string => join(mkdtempSync(join(tmpdir(), "catallaxy-ens-deploy-")), "deployments", "ens-sepolia.json");

describe("the ENS deployment file", () => {
  it("keeps one entry per parent name and reads it back", () => {
    const path = file();
    const first = { parent: "spike06.catallaxy.eth", registry: "0x09554B3f9485dA9c0fcf5b8e935a414226c84FB5", resolver: "0xC808fd022D9466Da257A68003020318c80a143eb", fromBlock: 12_268_239n } as const;
    const second = { ...first, parent: "train.catallaxy.eth", fromBlock: 12_300_000n };
    writeEnsDeployment(first, path);
    writeEnsDeployment(second, path);
    expect(readEnsDeployment("spike06.catallaxy.eth", path)).toEqual(first);
    expect(readEnsDeployment("train.catallaxy.eth", path)).toEqual(second);
    expect(readEnsDeployment("other.catallaxy.eth", path)).toBeNull();
  });

  it("refuses a file that is not a deployment file", () => {
    const path = file();
    writeEnsDeployment({ parent: "a.eth", registry: "0x09554B3f9485dA9c0fcf5b8e935a414226c84FB5", resolver: "0xC808fd022D9466Da257A68003020318c80a143eb", fromBlock: 1n }, path);
    writeFileSync(path, '{"network":"mainnet","names":{}}');
    expect(() => readEnsDeployment("a.eth", path)).toThrow("not an ENS deployment file");
  });
});

import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EnvError, envFiles, hederaEnvSchema, modelEnvSchema, parseEnv } from "./env";

const SECRET = "ab".repeat(32);

const good = {
  HEDERA_NETWORK: "testnet",
  HEDERA_OPERATOR_ID: "0.0.1234",
  HEDERA_OPERATOR_KEY: `0x${SECRET}`,
  MIND_SEED: SECRET,
};

describe("parseEnv", () => {
  it("accepts a complete Hedera environment", () => {
    expect(parseEnv(hederaEnvSchema, good).HEDERA_OPERATOR_ID).toBe("0.0.1234");
  });

  it("names a missing variable", () => {
    const { MIND_SEED: _omitted, ...rest } = good;
    expect(() => parseEnv(hederaEnvSchema, rest)).toThrow(/MIND_SEED: is not set/);
  });

  it("treats a blank value as not set", () => {
    expect(() => parseEnv(hederaEnvSchema, { ...good, HEDERA_OPERATOR_ID: "  " })).toThrow(
      /HEDERA_OPERATOR_ID: is not set/,
    );
  });

  it("never echoes a secret value in the error", () => {
    const badKey = `${SECRET}zz`;
    try {
      parseEnv(hederaEnvSchema, { ...good, HEDERA_OPERATOR_KEY: badKey });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      const message = (error as Error).message;
      expect(message).toContain("HEDERA_OPERATOR_KEY");
      expect(message).not.toContain(SECRET);
    }
  });

  it("applies the spend-cap defaults", () => {
    const env = parseEnv(modelEnvSchema, {});
    expect(env.MAX_USD_PER_RUN).toBe(5);
    expect(env.MAX_USD_PER_DAY).toBe(10);
  });
});

describe("envFiles", () => {
  const dir = mkdtempSync(join(tmpdir(), "catallaxy-env-"));
  const base = join(dir, ".env");
  const layer = join(dir, ".env.mainnet");
  writeFileSync(base, "HEDERA_NETWORK=testnet\n");
  writeFileSync(layer, "HEDERA_NETWORK=mainnet\n");

  it("loads the file CATALLAXY_ENV names before .env, so its values win", () => {
    expect(envFiles(layer, base)).toEqual([layer, base]);
    expect(envFiles(undefined, base)).toEqual([base]);
    expect(envFiles("  ", base)).toEqual([base]);
  });

  it("refuses a CATALLAXY_ENV that names no file", () => {
    expect(() => envFiles(join(dir, "missing"), base)).toThrow(EnvError);
  });
});

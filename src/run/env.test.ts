import { describe, expect, it } from "vitest";
import { EnvError, hederaEnvSchema, modelEnvSchema, parseEnv } from "./env";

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

import { describe, expect, it } from "vitest";
import { runConfig } from "./config";
import { EnvError, engineEnvSchema, parseEnv } from "./env";

describe("runConfig", () => {
  it("keeps the paper's text rule when the environment says nothing", () => {
    expect(runConfig(parseEnv(engineEnvSchema, {})).bidScheme).toBe("max_plus_eps");
  });

  it("takes the bid rule from the environment", () => {
    expect(runConfig(parseEnv(engineEnvSchema, { BID_SCHEME: "fixed" })).bidScheme).toBe("fixed");
  });

  it("treats an empty value as not set", () => {
    expect(runConfig(parseEnv(engineEnvSchema, { BID_SCHEME: " " })).bidScheme).toBe("max_plus_eps");
  });

  it("lets the command's own settings win and keeps the rest of the defaults", () => {
    const config = runConfig(parseEnv(engineEnvSchema, { BID_SCHEME: "fixed" }), { maxPopulation: 12 });
    expect(config.maxPopulation).toBe(12);
    expect(config.bidScheme).toBe("fixed");
    expect(config.baseBid).toBe(runConfig({}).baseBid);
  });

  it("refuses a rule it does not know, naming the variable and not the value", () => {
    expect(() => parseEnv(engineEnvSchema, { BID_SCHEME: "random" })).toThrow(EnvError);
    expect(() => parseEnv(engineEnvSchema, { BID_SCHEME: "random" })).toThrow(/BID_SCHEME: must be max_plus_eps or fixed/);
  });
});

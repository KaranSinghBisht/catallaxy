import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_BYTES } from "../chain/fake";
import { engineConfig, engineConfigSchema, PAPER_RESEARCH_CONFIG } from "./config";
import { foundingMessage, type FoundingSeed } from "./messages";
import { hbar } from "./money";

/** The repo's founders (src/run/assemble.ts): one mind per layer-1 role and a second reporter. */
const founders: FoundingSeed[] = ["powers", "depth", "holders", "swap", "reporter", "reporter"].map((role) => ({
  role,
  terminal: role === "reporter",
}));

describe("the founding message", () => {
  it("carries the whole config, the float and which founders close jobs", () => {
    const message = foundingMessage(PAPER_RESEARCH_CONFIG, founders, hbar(200));
    expect(message).toMatchObject({ v: 1, t: "found", house: hbar(200), seeds: 6, term: ["m05", "m06"], bids: {} });
    expect(engineConfigSchema.parse(message.cfg)).toEqual(PAPER_RESEARCH_CONFIG);
  });

  it("names the founders that start with a bid", () => {
    const seeds: FoundingSeed[] = [
      { role: "powers", terminal: false, bid: hbar(0.11) },
      { role: "depth", terminal: false, bid: null },
      { role: "reporter", terminal: true },
    ];
    expect(foundingMessage(engineConfig(), seeds, 0)).toMatchObject({ term: ["m03"], bids: { m01: hbar(0.11) } });
  });

  it("fits in one topic message with the run's name added", () => {
    const config = engineConfig({ protectedRoles: ["powers", "depth", "holders", "swap", "reporter"] });
    const message = { ...foundingMessage(config, founders, hbar(1_000_000)), run: "r".repeat(30) };
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
  });
});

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
    expect(foundingMessage(engineConfig(), seeds, 0)).toMatchObject({ term: ["m03"], b: [hbar(0.11), null, null] });
    expect(foundingMessage(engineConfig(), seeds, 0)).not.toHaveProperty("bids");
  });

  it("names the trained run a final run's founders copy, and fits with 24 founders that all have bids", () => {
    const seeds: FoundingSeed[] = Array.from({ length: 24 }, (_, index) => ({ role: index < 4 ? "reporter" : "calc", terminal: index < 4, bid: hbar(0.25) + index }));
    const message = { ...foundingMessage(engineConfig(), seeds, hbar(1_000_000), "run-2"), run: "r".repeat(30) };
    expect(message).toMatchObject({ from: "run-2", seeds: 24 });
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
    expect(foundingMessage(engineConfig(), seeds, 0)).not.toHaveProperty("from");
  });

  it("fits in one topic message with the run's name added", () => {
    const config = engineConfig({ protectedRoles: ["powers", "depth", "holders", "swap", "reporter"] });
    const message = { ...foundingMessage(config, founders, hbar(1_000_000)), run: "r".repeat(30) };
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
  });
});

import { describe, expect, it } from "vitest";
import type { MindRecord } from "../../engine/ports";
import { caip10, dnsEncode, fromCaip10, hederaCoinType, labelFor, longZeroAddress, parentName, serviceNamespace } from "./names";
import { AGENT_CONTEXT, AGENT_WEB, changedValues, decodeMind, DESCRIPTION, encodeMind, fieldKey, keysOf, layoutFor } from "./records";

const hash = "a".repeat(64);
const record = (overrides: Partial<MindRecord> = {}): MindRecord => ({
  id: "m07",
  account: "0.0.11719025",
  serial: 7,
  role: "powers",
  status: "alive",
  bid: null,
  generation: 2,
  parent: "m03",
  method: "mutate",
  genomeHash: hash,
  ...overrides,
});
const layout = layoutFor({ parent: "train.catallaxy.eth", hederaNetwork: "testnet", lineageTopic: "0.0.11719131" });
const coin = "2147483944";

describe("ENS names for minds", () => {
  it("uses the mind ID as the label and refuses IDs that are not labels", () => {
    expect(labelFor("m07")).toBe("m07");
    expect(() => labelFor("M07")).toThrow("not a valid ENS label");
    expect(() => labelFor("m07.x")).toThrow("not a valid ENS label");
    expect(() => labelFor("")).toThrow("not a valid ENS label");
  });

  it("accepts only normalized .eth parents and derives the ENSIP-5 service namespace from the .eth name", () => {
    expect(parentName("catallaxy.eth")).toBe("catallaxy.eth");
    expect(() => parentName("Catallaxy.eth")).toThrow("not a normalized");
    expect(() => parentName("eth")).toThrow("not a normalized");
    expect(serviceNamespace("catallaxy.eth")).toBe("eth.catallaxy");
    expect(serviceNamespace("train.catallaxy.eth")).toBe("eth.catallaxy");
  });

  it("uses the ENSIP-11 coin types for Hedera's EVM chains", () => {
    expect(hederaCoinType("testnet")).toBe(2_147_483_944n);
    expect(hederaCoinType("mainnet")).toBe(2_147_483_943n);
  });

  it("writes the account as CAIP-10 and as its long-zero EVM address", () => {
    expect(caip10("testnet", "0.0.11719025")).toBe("hedera:testnet:0.0.11719025");
    expect(fromCaip10("testnet", "hedera:testnet:0.0.11719025")).toBe("0.0.11719025");
    expect(fromCaip10("mainnet", "hedera:testnet:0.0.11719025")).toBeNull();
    // 11719025 = 0xb2d171. Checked read-only: the relay reports the same balance for this address and the alias.
    expect(longZeroAddress("0.0.11719025")).toBe("0x0000000000000000000000000000000000b2d171");
    expect(() => longZeroAddress("0.0.x")).toThrow("not a Hedera account");
  });

  it("DNS-encodes names for the ENSv2 setters", () => {
    expect(dnsEncode("m07.catallaxy.eth")).toBe("0x036d303709636174616c6c6178790365746800");
  });
});

describe("a mind's ENS records", () => {
  it("holds every field under the project's namespace, plus a description and an ENSIP-26 agent-context", () => {
    const values = encodeMind(record({ bid: 12_000_000 }), layout);
    expect(values.texts).toMatchObject({
      "eth.catallaxy.account": "hedera:testnet:0.0.11719025",
      "eth.catallaxy.serial": "7",
      "eth.catallaxy.role": "powers",
      "eth.catallaxy.status": "alive",
      "eth.catallaxy.bid": "12000000",
      "eth.catallaxy.generation": "2",
      "eth.catallaxy.parent": "m03.train.catallaxy.eth",
      "eth.catallaxy.method": "mutate",
      "eth.catallaxy.genome-hash": hash,
      [DESCRIPTION]: "Catallaxy mind m07: powers, generation 2, born by mutate from m03. Alive.",
    });
    expect(values.texts[AGENT_CONTEXT]).toContain("A Catallaxy mind (powers)");
    expect(values.texts[AGENT_CONTEXT]).toContain("hedera:testnet:0.0.11719025");
    expect(values.texts[AGENT_CONTEXT]).toContain("Hedera testnet topic 0.0.11719131");
    expect(values.texts[AGENT_CONTEXT]?.length).toBeLessThan(300);
    expect(values.texts[AGENT_WEB]).toBeUndefined();
    expect(values.coins).toEqual({ [coin]: "0x0000000000000000000000000000000000b2d171" });
    expect(keysOf(layout).texts).toEqual(Object.keys(values.texts));
  });

  it("writes agent-endpoint[web] only when a page is given", () => {
    const withWeb = layoutFor({ parent: "catallaxy.eth", hederaNetwork: "testnet", agentWebUrl: (id) => `https://example.org/minds/${id}` });
    expect(encodeMind(record({ parent: null, method: "seed" }), withWeb).texts[AGENT_WEB]).toBe("https://example.org/minds/m07");
    expect(keysOf(withWeb).texts).toContain(AGENT_WEB);
  });

  it("clears the address of a bankrupt mind but keeps its account ID and name", () => {
    const values = encodeMind(record({ status: "bankrupt" }), layout);
    expect(values.coins[coin]).toBe("0x");
    expect(values.texts["eth.catallaxy.account"]).toBe("hedera:testnet:0.0.11719025");
    expect(values.texts[DESCRIPTION]).toContain("Bankrupt.");
  });

  it("finds only the values that changed", () => {
    const born = encodeMind(record(), layout);
    const bid = encodeMind(record({ bid: 11_000_000 }), layout);
    expect(changedValues(born, bid)).toEqual({ texts: { "eth.catallaxy.bid": "11000000" }, coins: {} });
    const dead = encodeMind(record({ bid: 11_000_000, status: "bankrupt" }), layout);
    const changes = changedValues(bid, dead);
    expect(Object.keys(changes.texts).sort()).toEqual([DESCRIPTION, "eth.catallaxy.status"]);
    expect(changes.coins).toEqual({ [coin]: "0x" });
    expect(changedValues(dead, dead)).toEqual({ texts: {}, coins: {} });
    expect(changedValues({ texts: {}, coins: { [coin]: "0x00000000000000000000000000000000000000AB" } }, { texts: {}, coins: { [coin]: "0x00000000000000000000000000000000000000ab" } })).toEqual({ texts: {}, coins: {} });
  });

  it("reads a record back from its text records", () => {
    for (const original of [record(), record({ bid: 5, status: "bankrupt" }), record({ parent: null, method: "seed", generation: 0 })]) {
      const decoded = decodeMind("m07", encodeMind(original, layout).texts, layout);
      expect(decoded).toEqual({ ok: true, record: original });
    }
  });

  it("says why text records do not make a mind", () => {
    const texts = { ...encodeMind(record(), layout).texts };
    expect(decodeMind("m07", {}, layout)).toMatchObject({ ok: false, reason: expect.stringContaining("no Hedera testnet account") });
    texts[fieldKey(layout, "serial")] = "seven";
    expect(decodeMind("m07", texts, layout)).toMatchObject({ ok: false, reason: expect.stringContaining("serial") });
    texts[fieldKey(layout, "serial")] = "7";
    texts[fieldKey(layout, "parent")] = "m03.other.eth";
    expect(decodeMind("m07", texts, layout)).toMatchObject({ ok: false, reason: expect.stringContaining("not under train.catallaxy.eth") });
  });
});

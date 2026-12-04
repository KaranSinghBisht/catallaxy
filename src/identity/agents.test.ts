import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Hex } from "../chain/evm";
import type { MindRecord } from "../engine/ports";
import { agentMind, finishMind, isDone, minds, stepsLeft, type AgentRegistryPort, type IdentityPorts } from "./agents";
import { readAgentUri } from "./erc8004";
import { emptyEntry, readIdentity, writeIdentity, type IdentityState } from "./state";

const REGISTRAR = "0x92d2175178ece026ccd00094b68b5608afb7e96d";
const ALIAS = "0x88ABFF49B63934AC9814CF6DAF300C4B1FF08DE5" as Hex;

const record = (id: string, serial: number, status: MindRecord["status"] = "alive"): MindRecord => ({
  id, account: `0.0.${1000 + serial}`, serial, role: "holders", status, bid: 10, generation: 2, parent: null, method: "seed", genomeHash: "a".repeat(64),
});

class FakeRegistry implements AgentRegistryPort {
  readonly calls: string[] = [];
  readonly uris = new Map<bigint, string>();
  failTransfer = false;
  private next = 300n;

  async register() {
    this.calls.push("register");
    this.next += 1n;
    return { agentId: this.next, transactionId: `reg-${this.next}` };
  }

  async setUri(agentId: bigint, uri: string) {
    this.calls.push(`uri ${agentId}`);
    this.uris.set(agentId, uri);
    return `uri-${agentId}`;
  }

  async transfer(agentId: bigint, to: Hex) {
    if (this.failTransfer) throw new Error("INSUFFICIENT_PAYER_BALANCE");
    this.calls.push(`transfer ${agentId} ${to}`);
    return `transfer-${agentId}`;
  }
}

function ports(registry: FakeRegistry, withEns: boolean) {
  const saved: IdentityState[] = [];
  const texts: string[] = [];
  const value: IdentityPorts = {
    registry,
    addressOf: async () => ALIAS,
    writeText: withEns ? async (name, key, text) => { texts.push(`${name} ${key}=${text}`); return "0xens"; } : null,
    save: (state) => saved.push(state),
  };
  return { value, saved, texts };
}

const fresh = (): IdentityState => ({ registry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e", registrar: REGISTRAR, agents: {} });

describe("which minds get an identity", () => {
  it("takes the living minds still to finish, oldest first, up to the limit", () => {
    const records = [record("m9", 9), record("m2", 2, "bankrupt"), record("m4", 4), record("m7", 7)];
    const state = { ...fresh(), agents: { m4: { ...emptyEntry, agentId: "301", register: "r", uri: "u", transfer: "t", owner: ALIAS.toLowerCase() } } };
    expect(minds(records, state, false, null).map((mind) => mind.id)).toEqual(["m7", "m9"]);
    expect(minds(records, state, true, null).map((mind) => mind.id)).toEqual(["m4", "m7", "m9"]);
    expect(minds(records, state, false, 1).map((mind) => mind.id)).toEqual(["m7"]);
    expect(stepsLeft(state.agents.m4, true)).toEqual(["ENSIP-25 record"]);
    expect(stepsLeft(undefined, false)).toEqual(["register", "set its URI", "hand it over"]);
  });
});

describe("finishing a mind", () => {
  it("registers it, gives it its file, hands it to its alias and writes its ENSIP-25 record, saving each step", async () => {
    const registry = new FakeRegistry();
    const { value, saved, texts } = ports(registry, true);
    const mind = agentMind(record("m64", 64), "run-2", "run-2.catallaxy.eth");
    const state = await finishMind(mind, fresh(), value);
    expect(registry.calls).toEqual(["register", "uri 301", `transfer 301 ${ALIAS.toLowerCase()}`]);
    expect(texts).toEqual(["m64.run-2.catallaxy.eth agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][301]=1"]);
    expect(saved).toHaveLength(4);
    expect(state.agents.m64).toEqual({ agentId: "301", owner: ALIAS.toLowerCase(), register: "reg-301", uri: "uri-301", transfer: "transfer-301", ensRecord: "0xens" });
    const file = readAgentUri(registry.uris.get(301n) ?? "");
    expect(file?.registrations).toEqual([{ agentId: 301, agentRegistry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e" }]);
    expect(file?.services[0]).toEqual({ name: "ENS", endpoint: "m64.run-2.catallaxy.eth", version: "v1" });
    expect(isDone(state.agents.m64, true)).toBe(true);
  });

  it("goes on from the step it stopped at, and keeps the steps done when one fails", async () => {
    const registry = new FakeRegistry();
    registry.failTransfer = true;
    const { value, saved } = ports(registry, false);
    const mind = agentMind(record("m5", 5), "run-1", null);
    await expect(finishMind(mind, fresh(), value)).rejects.toThrow("INSUFFICIENT_PAYER_BALANCE");
    const stopped = saved.at(-1) ?? fresh();
    expect(stopped.agents.m5).toMatchObject({ agentId: "301", uri: "uri-301", transfer: null });

    registry.failTransfer = false;
    registry.calls.length = 0;
    const state = await finishMind(mind, stopped, value);
    expect(registry.calls).toEqual([`transfer 301 ${ALIAS.toLowerCase()}`]);
    expect(state.agents.m5?.ensRecord).toBeNull();
    expect(isDone(state.agents.m5, false)).toBe(true);
  });

  it("writes no ENS record for a run without ENS names, even when asked", async () => {
    const registry = new FakeRegistry();
    const { value, texts } = ports(registry, true);
    await finishMind(agentMind(record("m1", 1), "run-1", null), fresh(), value);
    expect(texts).toEqual([]);
  });
});

describe("the identity file", () => {
  it("round-trips, and refuses one another account started", () => {
    const path = join(mkdtempSync(join(tmpdir(), "identity-")), "run", "identity.json");
    expect(readIdentity(path, REGISTRAR.toUpperCase().replace("0X", "0x"))).toEqual(fresh());
    const state = { ...fresh(), agents: { m1: { ...emptyEntry, agentId: "7", register: "r" } } };
    writeIdentity(path, state);
    expect(readIdentity(path, REGISTRAR)).toEqual(state);
    expect(() => readIdentity(path, "0x0000000000000000000000000000000000000001")).toThrow("was started by");
    writeFileSync(path, JSON.stringify({ ...state, registry: "eip155:1:0x8004" }));
    expect(() => readIdentity(path, REGISTRAR)).toThrow("is for the registry");
  });
});

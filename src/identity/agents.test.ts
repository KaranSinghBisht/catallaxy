import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Hex } from "../chain/evm";
import type { MindRecord } from "../engine/ports";
import { agentMind, finishMind, isDone, minds, stepsLeft, type AgentRegistryPort, type IdentityPorts } from "./agents";
import { readAgentUri } from "./erc8004";
import { emptyEntry, readIdentity, writeIdentity, type IdentityState } from "./state";

const REGISTRAR = "0x92d2175178ece026ccd00094b68b5608afb7e96d" as Hex;
const ALIAS = "0x88ABFF49B63934AC9814CF6DAF300C4B1FF08DE5" as Hex;
const alias = ALIAS.toLowerCase();

const record = (id: string, serial: number, status: MindRecord["status"] = "alive"): MindRecord => ({
  id, account: `0.0.${1000 + serial}`, serial, role: "holders", status, bid: 10, generation: 2, parent: null, method: "seed", genomeHash: "a".repeat(64),
});

/** The registry and the network as one fake: a call can land and then "lose" its reply. */
class FakeRegistry implements AgentRegistryPort {
  readonly calls: string[] = [];
  readonly uris = new Map<bigint, string>();
  readonly owners = new Map<bigint, string>();
  /** Transactions that reached the network, with what they returned. */
  readonly landed = new Map<string, bigint | true>();
  failTransfer = false;
  /** The next call of this kind lands, but the command stops before it hears back. */
  lose: "register" | "transfer" | null = null;
  private next = 300n;
  private serial = 0;

  newTransaction(): string {
    this.serial += 1;
    return `0.0.5@1800000000.${this.serial}`;
  }

  async register(transactionId: string) {
    this.calls.push("register");
    this.next += 1n;
    this.owners.set(this.next, REGISTRAR);
    this.landed.set(transactionId, this.next);
    if (this.lose === "register") { this.lose = null; throw new Error("the record never came back"); }
    return this.next;
  }

  async registered(transactionId: string) {
    const value = this.landed.get(transactionId);
    return typeof value === "bigint" ? value : null;
  }

  async setUri(agentId: bigint, uri: string) {
    this.calls.push(`uri ${agentId}`);
    this.uris.set(agentId, uri);
    return `uri-${agentId}`;
  }

  async ownerOf(agentId: bigint) {
    return (this.owners.get(agentId) ?? null) as Hex | null;
  }

  async transfer(agentId: bigint, to: Hex, transactionId: string) {
    if (this.failTransfer) throw new Error("INSUFFICIENT_PAYER_BALANCE");
    this.calls.push(`transfer ${agentId} ${to}`);
    this.owners.set(agentId, to);
    this.landed.set(transactionId, true);
    if (this.lose === "transfer") { this.lose = null; throw new Error("the receipt never came back"); }
    return transactionId;
  }

  async transferred(transactionId: string) {
    return this.landed.get(transactionId) === true;
  }
}

function ports(registry: FakeRegistry, withEns: boolean, owner: () => Promise<Hex> = async () => ALIAS) {
  const saved: IdentityState[] = [];
  const texts: string[] = [];
  const value: IdentityPorts = {
    registry,
    registrar: REGISTRAR,
    ownerFor: owner,
    writeText: withEns ? async (name, key, text) => { texts.push(`${name} ${key}=${text}`); return "0xens"; } : null,
    save: (state) => saved.push(state),
  };
  return { value, saved, texts };
}

const fresh = (): IdentityState => ({ registry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e", registrar: REGISTRAR, agents: {} });
const lastSaved = (saved: IdentityState[]): IdentityState => saved.at(-1) ?? fresh();

describe("which minds get an identity", () => {
  it("takes the living minds still to finish, oldest first, up to the limit", () => {
    const records = [record("m9", 9), record("m2", 2, "bankrupt"), record("m4", 4), record("m7", 7)];
    const state = { ...fresh(), agents: { m4: { ...emptyEntry, agentId: "301", register: "r", uri: "u", transfer: "t", owner: alias } } };
    expect(minds(records, state, false, null).map((mind) => mind.id)).toEqual(["m7", "m9"]);
    expect(minds(records, state, true, null).map((mind) => mind.id)).toEqual(["m4", "m7", "m9"]);
    expect(minds(records, state, false, 1).map((mind) => mind.id)).toEqual(["m7"]);
    expect(stepsLeft(state.agents.m4, true)).toEqual(["ENSIP-25 record"]);
    expect(stepsLeft(undefined, false)).toEqual(["register", "set its URI", "hand it over"]);
    expect(stepsLeft({ ...emptyEntry, registerSent: "x" }, false)[0]).toBe("check the register sent earlier");
  });
});

describe("finishing a mind", () => {
  it("registers it, gives it its file, hands it to its alias and writes its ENSIP-25 record, saving each step", async () => {
    const registry = new FakeRegistry();
    const { value, saved, texts } = ports(registry, true);
    const mind = agentMind(record("m64", 64), "run-2", "run-2.catallaxy.eth");
    const state = await finishMind(mind, fresh(), value);
    expect(registry.calls).toEqual(["register", "uri 301", `transfer 301 ${alias}`]);
    expect(texts).toEqual(["m64.run-2.catallaxy.eth agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][301]=1"]);
    expect(saved).toHaveLength(7);
    expect(state.agents.m64).toEqual({
      agentId: "301", owner: alias, register: "0.0.5@1800000000.1", registerSent: null, uri: "uri-301",
      transfer: "0.0.5@1800000000.2", transferSent: null, ensRecord: "0xens",
    });
    const file = readAgentUri(registry.uris.get(301n) ?? "");
    expect(file?.registrations).toEqual([{ agentId: 301, agentRegistry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e" }]);
    expect(file?.services[0]).toEqual({ name: "ENS", endpoint: "m64.run-2.catallaxy.eth", version: "v1" });
    expect(isDone(state.agents.m64, true)).toBe(true);
  });

  it("checks the mind's address before paying for anything", async () => {
    const registry = new FakeRegistry();
    const { value, saved } = ports(registry, false, async () => { throw new Error("m5: its account 0.0.1005 was deleted"); });
    await expect(finishMind(agentMind(record("m5", 5), "run-1", null), fresh(), value)).rejects.toThrow("was deleted");
    expect(registry.calls).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("goes on from the step it stopped at, and keeps the steps done when one fails", async () => {
    const registry = new FakeRegistry();
    registry.failTransfer = true;
    const { value, saved } = ports(registry, false);
    const mind = agentMind(record("m5", 5), "run-1", null);
    await expect(finishMind(mind, fresh(), value)).rejects.toThrow("INSUFFICIENT_PAYER_BALANCE");
    expect(lastSaved(saved).agents.m5).toMatchObject({ agentId: "301", uri: "uri-301", transfer: null });

    registry.failTransfer = false;
    registry.calls.length = 0;
    const state = await finishMind(mind, lastSaved(saved), value);
    expect(registry.calls).toEqual([`transfer 301 ${alias}`]);
    expect(state.agents.m5?.ensRecord).toBeNull();
    expect(isDone(state.agents.m5, false)).toBe(true);
  });

  it("never registers a mind twice when the command stopped before hearing back from register()", async () => {
    const registry = new FakeRegistry();
    registry.lose = "register";
    const { value, saved } = ports(registry, false);
    const mind = agentMind(record("m5", 5), "run-1", null);
    await expect(finishMind(mind, fresh(), value)).rejects.toThrow("never came back");
    expect(lastSaved(saved).agents.m5).toMatchObject({ agentId: null, registerSent: "0.0.5@1800000000.1" });

    registry.calls.length = 0;
    const state = await finishMind(mind, lastSaved(saved), value);
    expect(registry.calls).toEqual(["uri 301", `transfer 301 ${alias}`]);
    expect(state.agents.m5).toMatchObject({ agentId: "301", register: "0.0.5@1800000000.1", registerSent: null });
  });

  it("registers again when the register sent earlier never reached the network", async () => {
    const registry = new FakeRegistry();
    const { value } = ports(registry, false);
    const stopped = { ...fresh(), agents: { m5: { ...emptyEntry, owner: alias, registerSent: "0.0.5@1700000000.9" } } };
    const state = await finishMind(agentMind(record("m5", 5), "run-1", null), stopped, value);
    expect(registry.calls).toEqual(["register", "uri 301", `transfer 301 ${alias}`]);
    expect(state.agents.m5?.register).toBe("0.0.5@1800000000.1");
  });

  it("records a handover that went through before the command heard back, without sending it again", async () => {
    const registry = new FakeRegistry();
    registry.lose = "transfer";
    const { value, saved } = ports(registry, false);
    const mind = agentMind(record("m5", 5), "run-1", null);
    await expect(finishMind(mind, fresh(), value)).rejects.toThrow("never came back");
    expect(lastSaved(saved).agents.m5).toMatchObject({ transfer: null, transferSent: "0.0.5@1800000000.2" });

    registry.calls.length = 0;
    const state = await finishMind(mind, lastSaved(saved), value);
    expect(registry.calls).toEqual([]);
    expect(state.agents.m5).toMatchObject({ transfer: "0.0.5@1800000000.2", transferSent: null });
  });

  it("refuses to hand over an agent the registrar no longer holds", async () => {
    const registry = new FakeRegistry();
    registry.owners.set(301n, "0x0000000000000000000000000000000000000bad");
    const { value } = ports(registry, false);
    const stopped = { ...fresh(), agents: { m5: { ...emptyEntry, owner: alias, agentId: "301", register: "r", uri: "u" } } };
    await expect(finishMind(agentMind(record("m5", 5), "run-1", null), stopped, value)).rejects.toThrow("not by the registrar");
    expect(registry.calls).toEqual([]);
  });

  it("refuses a mind whose address changed since its entry was started", async () => {
    const registry = new FakeRegistry();
    const { value } = ports(registry, false);
    const stopped = { ...fresh(), agents: { m5: { ...emptyEntry, owner: "0x0000000000000000000000000000000000000001" } } };
    await expect(finishMind(agentMind(record("m5", 5), "run-1", null), stopped, value)).rejects.toThrow("was started for");
  });

  it("writes no ENS record for a run without ENS names, even when asked", async () => {
    const registry = new FakeRegistry();
    const { value, texts } = ports(registry, true);
    await finishMind(agentMind(record("m1", 1), "run-1", null), fresh(), value);
    expect(texts).toEqual([]);
  });
});

describe("the identity file", () => {
  it("round-trips, reads a file written before the sent fields existed, and refuses one another account started", () => {
    const path = join(mkdtempSync(join(tmpdir(), "identity-")), "run", "identity.json");
    expect(readIdentity(path, REGISTRAR.toUpperCase().replace("0X", "0x"))).toEqual(fresh());
    const state = { ...fresh(), agents: { m1: { ...emptyEntry, agentId: "7", register: "r" } } };
    writeIdentity(path, state);
    expect(readIdentity(path, REGISTRAR)).toEqual(state);
    const { registerSent: _a, transferSent: _b, ...older } = state.agents.m1;
    writeFileSync(path, JSON.stringify({ ...state, agents: { m1: older } }));
    expect(readIdentity(path, REGISTRAR)).toEqual(state);
    expect(() => readIdentity(path, "0x0000000000000000000000000000000000000001")).toThrow("was started by");
    writeFileSync(path, JSON.stringify({ ...state, registry: "eip155:1:0x8004" }));
    expect(() => readIdentity(path, REGISTRAR)).toThrow("is for the registry");
  });
});

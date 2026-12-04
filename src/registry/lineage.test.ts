import { describe, expect, it } from "vitest";
import type { MindRecord } from "../engine/ports";
import type { LineageMsg } from "../replay/messages";
import { compareWithTopic, populationFromLineage } from "./lineage";

const HASH = "a".repeat(64);
let seq = 0;
const birth = (id: string, extra: Partial<Extract<LineageMsg, { t: "birth" }>> = {}): LineageMsg => ({
  v: 1, t: "birth", id, a: `0.0.${100 + Number(id.slice(1))}`, n: Number(id.slice(1)), r: "depth", g: 0, by: null, how: "seed", why: "seed", j: null, h: HASH, seq: ++seq, ...extra,
});
const death = (id: string): LineageMsg => ({ v: 1, t: "death", id, why: "job", j: "t01", seq: ++seq });
const record = (id: string, extra: Partial<MindRecord> = {}): MindRecord => ({
  id, account: `0.0.${100 + Number(id.slice(1))}`, serial: Number(id.slice(1)), role: "depth", status: "alive", bid: 11_000_000, generation: 0, parent: null, method: "seed", genomeHash: HASH, ...extra,
});

describe("the lineage topic's population", () => {
  it("follows births and deaths in order", () => {
    const topic = populationFromLineage([birth("m01"), birth("m02"), death("m02"), birth("m03", { g: 1, by: "m01", how: "mutate" })]);
    expect(topic.problems).toEqual([]);
    expect(topic.records.map((mind) => [mind.id, mind.status, mind.parent])).toEqual([["m01", "alive", null], ["m02", "bankrupt", null], ["m03", "alive", "m01"]]);
  });

  it("lists messages that do not fit instead of dropping them", () => {
    const topic = populationFromLineage([birth("m01"), birth("m01"), death("m09"), death("m01"), death("m01")]);
    expect(topic.problems).toHaveLength(3);
    expect(topic.problems.join("\n")).toMatch(/m01 is born a second time[\s\S]*m09 dies but was never born[\s\S]*m01 dies a second time/);
  });
});

describe("ENS against the topic", () => {
  const topic = populationFromLineage([birth("m01"), birth("m02"), death("m02"), birth("m03")]);

  it("agrees when ENS holds what the topic says, whatever the bids", () => {
    const ens = { records: [record("m01", { bid: 5 }), record("m02", { status: "bankrupt" }), record("m03")], skipped: [] };
    expect(compareWithTopic(topic, ens, () => undefined)).toEqual({ repairs: [], unknown: [] });
  });

  it("repairs ENS from the topic: a missed death, a missing name and a wrong field", () => {
    const ens = { records: [record("m01", { role: "swap" }), record("m02"), record("m07")], skipped: [] };
    const { repairs, unknown } = compareWithTopic(topic, ens, (id) => (id === "m03" ? 12_000_000 : undefined));
    expect(repairs.map((repair) => [repair.id, repair.fields])).toEqual([["m01", ["role"]], ["m02", ["status"]], ["m03", ["missing"]]]);
    expect(repairs[0]?.record).toEqual(record("m01"));
    expect(repairs[1]?.record.status).toBe("bankrupt");
    // The topic has no bids: the run's file gives one, or else ENS keeps its own.
    expect(repairs[2]?.record.bid).toBe(12_000_000);
    expect(unknown).toEqual(["m07"]);
  });

  it("leaves the bid empty when neither the file nor ENS has one", () => {
    const { repairs } = compareWithTopic(populationFromLineage([birth("m04")]), { records: [], skipped: [] }, () => null);
    expect(repairs[0]?.record.bid).toBeNull();
  });
});

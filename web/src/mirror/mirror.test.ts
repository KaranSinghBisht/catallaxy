import { describe, expect, it } from "vitest";
import type { Fetcher } from "../data/fetchJson";
import { looksLikeName, resolveName } from "../names/resolveName";
import { applyPage, emptyLive, nextDelay } from "./live";
import { parseMessage } from "./messages";
import { decodeBody, readTopic, type TopicPage } from "./topics";

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value), "utf8").toString("base64");

const step = (j: string, s: number, run = "r1") => ({ v: 1, t: "step", run, j, m: "train", s, b: { m01: 11_000_000, m02: 12_000_000 }, w: "m02", p: "house", x: 12_000_000, h: "ab", f: false });
const job = (j: string, run = "r1") => ({ v: 1, t: "job", run, j, f: "A", k: "0.0.1", n: "testnet", at: null, brief: "Buy 1 HBAR of 0.0.1 only if safe.", c: "cc" });
const result = (j: string) => ({ v: 1, t: "result", run: "r1", j, m: "train", s: 9_000, e: "final_answer", void: false, tx: ["0.0.5@1.2"] });

function page(bodies: unknown[], first = 1): TopicPage {
  return { messages: bodies.map((body, index) => ({ sequence: first + index, timestamp: `${index}.0`, body })), undecodable: 0, complete: true };
}

describe("topic bodies", () => {
  it("decodes base64 JSON, including non-ASCII text", () => {
    expect(decodeBody(encode({ brief: "Kaufe 1 HBAR — nur wenn sicher" }))).toEqual({ brief: "Kaufe 1 HBAR — nur wenn sicher" });
  });
  it("throws on a body that is not JSON", () => {
    expect(() => decodeBody(btoa("not json"))).toThrow();
  });
});

describe("reading a topic", () => {
  const raw = (n: number, body: unknown) => ({ sequence_number: n, consensus_timestamp: `${n}.000000000`, message: encode(body), topic_id: "0.0.2" });

  it("follows page links, decodes bodies and counts the ones it cannot read", async () => {
    const calls: string[] = [];
    const fetcher: Fetcher = async (url) => {
      calls.push(url);
      if (calls.length === 1) return Response.json({ messages: [raw(1, { a: 1 }), { sequence_number: 2, consensus_timestamp: "2.0", message: btoa("nope") }], links: { next: "/api/v1/topics/0.0.2/messages?limit=100&order=asc&sequencenumber=gt:2" } });
      return Response.json({ messages: [raw(3, { a: 3 })], links: { next: null } });
    };
    const result = await readTopic({ mirrorBase: "https://m.example", topic: "0.0.2", after: 0, fetcher });
    expect(result.messages.map((message) => message.sequence)).toEqual([1, 3]);
    expect(result.undecodable).toBe(1);
    expect(result.complete).toBe(true);
    expect(calls[0]).toBe("https://m.example/api/v1/topics/0.0.2/messages?limit=100&order=asc&sequencenumber=gte:1");
  });

  it("does not follow a next link that points anywhere else, and reports an unfinished read", async () => {
    const fetcher: Fetcher = async () => Response.json({ messages: [raw(1, {})], links: { next: "https://evil.example/steal" } });
    expect((await readTopic({ mirrorBase: "https://m.example", topic: "0.0.2", after: 0, fetcher })).complete).toBe(true);
    const endless: Fetcher = async () => Response.json({ messages: [raw(1, {})], links: { next: "/api/v1/topics/0.0.2/messages?limit=100" } });
    const capped = await readTopic({ mirrorBase: "https://m.example", topic: "0.0.2", after: 0, fetcher: endless, maxPages: 2 });
    expect(capped.complete).toBe(false);
    expect(capped.messages).toHaveLength(2);
  });

  it("rejects a topic ID that is not an entity ID, and an error status", async () => {
    await expect(readTopic({ mirrorBase: "https://m.example", topic: "0.0.2/../../x", after: 0 })).rejects.toThrow(/not a topic ID/);
    const limited: Fetcher = async () => new Response("slow down", { status: 429 });
    await expect(readTopic({ mirrorBase: "https://m.example", topic: "0.0.2", after: 0, fetcher: limited })).rejects.toThrow(/answered 429/);
  });
});

describe("sorting messages", () => {
  it("keeps only messages whose run is this run", () => {
    expect(parseMessage(step("t01", 1), "r1").kind).toBe("mine");
    expect(parseMessage(step("t01", 1, "other"), "r1").kind).toBe("other-run");
    expect(parseMessage({ v: 1, t: "step" }, "r1").kind).toBe("other-run");
    expect(parseMessage("text", "r1").kind).toBe("other-run");
  });
  it("sets aside messages of this run it does not use", () => {
    expect(parseMessage({ v: 1, t: "rule", run: "r1", j: "t01", rule: {}, salt: "x" }, "r1").kind).toBe("unused");
    expect(parseMessage({ v: 1, t: "something-new", run: "r1" }, "r1").kind).toBe("ignored");
    expect(parseMessage({ ...step("t01", 1), s: "one" }, "r1").kind).toBe("ignored");
  });
});

describe("the live floor", () => {
  it("builds a job from its messages, in arrival order", () => {
    let state = applyPage(emptyLive, "jobs", page([job("t01")]), "r1");
    state = applyPage(state, "steps", page([step("t01", 1), step("t01", 2)], 10), "r1");
    state = applyPage(state, "jobs", page([result("t01")], 2), "r1");
    expect(state.order).toEqual(["t01"]);
    const built = state.jobs["t01"];
    expect(built?.brief).toMatch(/^Buy 1 HBAR/);
    expect(built?.attempts).toHaveLength(1);
    expect(built?.attempts[0]?.map((s) => s.s)).toEqual([1, 2]);
    expect(built?.result?.s).toBe(9_000);
    expect(state.cursors).toEqual({ jobs: 2, steps: 11, lineage: 0 });
  });

  it("tracks jobs and roles named __proto__ across pages", () => {
    const id = "__proto__";
    const birth = { v: 1, t: "birth", run: "r1", id, a: "0.0.1", n: 1, r: "swap", g: 0, by: null, how: "seed", why: "seed", j: null };
    let state = applyPage(emptyLive, "lineage", page([birth]), "r1");
    state = applyPage(state, "steps", page([step(id, 1)]), "r1");
    state = applyPage(state, "jobs", page([result(id)]), "r1");
    expect(state.order).toEqual([id]);
    expect(Object.keys(state.jobs)).toEqual([id]);
    expect(state.jobs[id]?.attempts[0]?.[0]?.j).toBe(id);
    expect(state.jobs[id]?.result?.s).toBe(9000);
    expect(state.roles[id]).toBe("swap");
  });

  it("skips other runs' messages but still moves the cursor past them", () => {
    const state = applyPage(emptyLive, "steps", page([step("x", 1, "old"), step("t01", 1)]), "r1");
    expect(state.order).toEqual(["t01"]);
    expect(state.cursors.steps).toBe(2);
  });

  it("starts another attempt when step numbers restart: the job was void and replayed", () => {
    const state = applyPage(emptyLive, "steps", page([step("t01", 1), step("t01", 2), step("t01", 1)]), "r1");
    expect(state.jobs["t01"]?.attempts.map((attempt) => attempt.length)).toEqual([2, 1]);
  });

  it("learns roles and attaches deaths and births to their job", () => {
    const birth = { v: 1, t: "birth", run: "r1", id: "m05", a: "0.0.9", n: 5, r: "swap", g: 1, by: "m03", how: "amend", why: "bankruptcy", j: "t02" };
    const seed = { ...birth, id: "m01", j: null, how: "seed", by: null, g: 0, r: "powers" };
    const death = { v: 1, t: "death", run: "r1", id: "m03", why: "job", j: "t02" };
    const state = applyPage(emptyLive, "lineage", page([seed, birth, death]), "r1");
    expect(state.roles).toEqual({ m01: "powers", m05: "swap" });
    expect(state.jobs["t02"]?.births.map((b) => b.id)).toEqual(["m05"]);
    expect(state.jobs["t02"]?.deaths.map((d) => d.id)).toEqual(["m03"]);
    expect(Object.keys(state.jobs)).toEqual(["t02"]);
  });

  it("counts messages it could not use and bodies it could not read", () => {
    const state = applyPage(emptyLive, "jobs", { ...page([{ v: 1, t: "rule", run: "r1" }, { v: 1, t: "something-new", run: "r1" }]), undecodable: 2 }, "r1");
    // A revealed rule is a known message the floor does not show; only the unknown format is counted.
    expect(state).toMatchObject({ ignored: 1, undecodable: 2 });
  });
});

describe("polite polling", () => {
  it("polls steadily while all is well and doubles after each failure up to a ceiling", () => {
    expect(nextDelay(60_000, true)).toBe(5_000);
    let delay = 5_000;
    const seen: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      delay = nextDelay(delay, false);
      seen.push(delay);
    }
    expect(seen).toEqual([10_000, 20_000, 40_000, 60_000, 60_000, 60_000]);
  });
  it("waits at least as long as the server asks", () => {
    expect(nextDelay(5_000, false, { retryAfter: 30_000 })).toBe(30_000);
    expect(nextDelay(5_000, false, { retryAfter: 600_000 })).toBe(60_000);
  });
});

describe("resolving a name", () => {
  it("says the registry is not connected and invents nothing", async () => {
    expect(await resolveName("  Powers-3.Catallaxy.eth ")).toEqual({ status: "not-connected", name: "powers-3.catallaxy.eth" });
  });
  it("recognises the shape of an ENS name", () => {
    expect(looksLikeName("powers-3.catallaxy.eth")).toBe(true);
    expect(looksLikeName("catallaxy")).toBe(false);
    expect(looksLikeName("a b.eth")).toBe(false);
  });
});

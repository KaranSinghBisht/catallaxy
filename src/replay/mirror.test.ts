import { describe, expect, it } from "vitest";
import { MirrorChain, MirrorShapeError, MirrorTopics, type MirrorGet } from "./mirror";

const topics = { jobs: "0.0.10", steps: "0.0.11", lineage: "0.0.12" };
const b64 = (value: unknown): string => Buffer.from(typeof value === "string" ? value : JSON.stringify(value), "utf8").toString("base64");
const message = (sequence: number, body: unknown) => ({ sequence_number: sequence, consensus_timestamp: `17000000${sequence}.000000001`, message: b64(body), chunk_info: null });

/** A mirror node that answers from a table of paths. */
function served(pages: Record<string, unknown>): MirrorGet & { asked: string[] } {
  const asked: string[] = [];
  const get = async (path: string): Promise<unknown> => {
    asked.push(path);
    return pages[path] ?? null;
  };
  return Object.assign(get, { asked });
}

describe("the mirror node's topics", () => {
  it("follows the pages and decodes each message", async () => {
    const second = "/api/v1/topics/0.0.11/messages?limit=100&order=asc&timestamp=gt:170000002.000000001";
    const get = served({
      "/api/v1/topics/0.0.11/messages?limit=100&order=asc": { messages: [message(1, { t: "step", run: "a" }), message(2, "not json")], links: { next: second } },
      [second]: { messages: [message(3, { t: "step", run: "b" })], links: { next: null } },
    });
    const entries = await new MirrorTopics(topics, get).read("steps");
    expect(entries.map((entry) => [entry.sequence, entry.body])).toEqual([
      [1, { t: "step", run: "a" }],
      [2, undefined],
      [3, { t: "step", run: "b" }],
    ]);
    expect(get.asked).toHaveLength(2);
  });

  it("refuses an answer in the wrong shape, and a next page elsewhere", async () => {
    const first = "/api/v1/topics/0.0.10/messages?limit=100&order=asc";
    await expect(new MirrorTopics(topics, served({ [first]: { messages: "x" } })).read("jobs")).rejects.toThrow(MirrorShapeError);
    const away = served({ [first]: { messages: [], links: { next: "https://example.com/x" } } });
    await expect(new MirrorTopics(topics, away).read("jobs")).rejects.toThrow("unexpected next page");
  });
});

describe("the mirror node's transactions and accounts", () => {
  it("looks a transaction up by the SDK's ID and keeps the parent's transfers", async () => {
    const get = served({
      "/api/v1/transactions/0.0.5-1700000000-000000123": {
        transactions: [
          { result: "SUCCESS", nonce: 1, scheduled: false, transfers: [{ account: "0.0.9", amount: 1 }] },
          { result: "SUCCESS", nonce: 0, scheduled: false, transfers: [{ account: "0.0.7", amount: 40 }, { account: "0.0.5", amount: -41 }, { account: "0.0.98", amount: 1 }] },
        ],
      },
    });
    const chain = new MirrorChain(get);
    expect(await chain.transaction("0.0.5@1700000000.000000123")).toEqual({
      status: "SUCCESS",
      legs: [{ account: "0.0.7", amount: 40 }, { account: "0.0.5", amount: -41 }, { account: "0.0.98", amount: 1 }],
    });
    expect(await chain.transaction("0.0.5@1700000000.000000999")).toBeNull();
    expect(await chain.transaction("fake-tx-1")).toEqual({ status: "not a transaction ID", legs: [] });
  });

  it("reads a balance and whether the account is deleted", async () => {
    const get = served({ "/api/v1/accounts/0.0.7?transactions=false": { account: "0.0.7", deleted: true, balance: { balance: 0, timestamp: "1" } } });
    const chain = new MirrorChain(get);
    expect(await chain.account("0.0.7")).toEqual({ balance: 0, deleted: true });
    expect(await chain.account("0.0.8")).toBeNull();
    expect(await chain.account("../../x")).toBeNull();
  });
});

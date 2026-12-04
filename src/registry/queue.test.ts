import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { EngineLog } from "../engine/ports";
import { DurableQueue, type QueueOptions } from "./queue";

const itemSchema = z.object({ n: z.number().int() });
type Item = z.infer<typeof itemSchema>;

interface Logged {
  readonly level: string;
  readonly message: string;
  readonly fields: Record<string, unknown>;
}

function recordingLog(): { log: EngineLog; lines: Logged[] } {
  const lines: Logged[] = [];
  const at = (level: string) => (message: string, fields: Record<string, unknown> = {}) => {
    lines.push({ level, message, fields });
  };
  return { log: { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") }, lines };
}

const queuePath = (): string => join(mkdtempSync(join(tmpdir(), "catallaxy-queue-")), "run", "ens-queue.json");
const noPause = async (): Promise<void> => {};

function queue(path: string, send: (item: Item) => Promise<void>, extra: Partial<QueueOptions<Item>> = {}) {
  const { log, lines } = recordingLog();
  const q = new DurableQueue<Item>({ path, schema: itemSchema, send, log, sleep: noPause, ...extra });
  return { q, lines };
}

describe("the durable write queue", () => {
  it("sends items in the order they were enqueued, one at a time", async () => {
    const sent: number[] = [];
    let inFlight = 0;
    const { q } = queue(queuePath(), async (item) => {
      inFlight += 1;
      expect(inFlight).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 1));
      sent.push(item.n);
      inFlight -= 1;
    });
    for (let n = 1; n <= 5; n += 1) q.enqueue({ n });
    await q.idle();
    expect(sent).toEqual([1, 2, 3, 4, 5]);
    expect(q.status()).toMatchObject({ pending: 0, failed: 0 });
  });

  it("retries the head after a failure, logs it, and keeps the order", async () => {
    const sent: number[] = [];
    let failures = 2;
    const pauses: number[] = [];
    const { q, lines } = queue(
      queuePath(),
      async (item) => {
        if (item.n === 1 && failures > 0) {
          failures -= 1;
          throw new Error("Sepolia is down; see https://rpc.example/secret-key");
        }
        sent.push(item.n);
      },
      { sleep: async (ms) => void pauses.push(ms) },
    );
    q.enqueue({ n: 1 });
    q.enqueue({ n: 2 });
    await q.idle();
    expect(sent).toEqual([1, 2]);
    expect(pauses).toEqual([1_000, 2_000]);
    const warnings = lines.filter((line) => line.level === "warn");
    expect(warnings).toHaveLength(2);
    expect(String(warnings[0]?.fields.error)).toContain("Sepolia is down");
    expect(String(warnings[0]?.fields.error)).not.toContain("secret-key");
    expect(lines.some((line) => line.message.includes("sent after retrying"))).toBe(true);
  });

  it("keeps unsent items in the file and a new queue sends them after a restart", async () => {
    const path = queuePath();
    const first = queue(path, async () => {}, { autostart: false });
    first.q.enqueue({ n: 1 });
    first.q.enqueue({ n: 2 });
    expect(JSON.parse(readFileSync(path, "utf8")).pending).toHaveLength(2);

    const sent: number[] = [];
    const second = queue(path, async (item) => void sent.push(item.n));
    second.q.enqueue({ n: 3 });
    await second.q.idle();
    expect(sent).toEqual([1, 2, 3]);
    expect(second.lines.some((line) => line.message.includes("resuming unsent writes"))).toBe(true);
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({ pending: [], failed: [], nextSeq: 3 });
  });

  it("remembers attempts across a restart", async () => {
    const path = queuePath();
    const first = queue(path, async () => Promise.reject(new Error("down")), { maxAttempts: 3 });
    first.q.enqueue({ n: 1 });
    await first.q.stop();
    const attemptsSoFar = JSON.parse(readFileSync(path, "utf8")).pending[0]?.attempts as number;
    expect(attemptsSoFar).toBeGreaterThanOrEqual(1);

    const second = queue(path, async () => Promise.reject(new Error("still down")), { maxAttempts: 3 });
    await second.q.idle();
    expect(second.q.failures()[0]).toMatchObject({ seq: 0, attempts: 3, error: "still down" });
  });

  it("gives up after maxAttempts, keeps the item in the failed list, goes on, and can retry it later", async () => {
    let healthy = false;
    const sent: number[] = [];
    const { q, lines } = queue(
      queuePath(),
      async (item) => {
        if (item.n === 1 && !healthy) throw new Error("insufficient funds");
        sent.push(item.n);
      },
      { maxAttempts: 3 },
    );
    q.enqueue({ n: 1 });
    q.enqueue({ n: 2 });
    await q.idle();
    expect(sent).toEqual([2]);
    expect(q.status()).toMatchObject({ pending: 0, failed: 1 });
    expect(q.failures()[0]).toMatchObject({ item: { n: 1 }, attempts: 3, error: "insufficient funds" });
    expect(lines.filter((line) => line.level === "error")).toHaveLength(1);

    healthy = true;
    expect(q.retryFailed()).toBe(1);
    await q.idle();
    expect(sent).toEqual([2, 1]);
    expect(q.status()).toMatchObject({ pending: 0, failed: 0 });
  });

  it("refuses an invalid item without throwing, and says so", async () => {
    const { q, lines } = queue(queuePath(), async () => {});
    expect(() => q.enqueue({ n: 1.5 })).not.toThrow();
    expect(q.status()).toMatchObject({ pending: 0, failed: 1 });
    expect(lines.find((line) => line.level === "error")?.message).toContain("invalid item");
  });

  it("stops during a pause without waiting it out", async () => {
    const { q } = queue(queuePath(), async () => Promise.reject(new Error("down")), {
      sleep: () => new Promise(() => {}),
    });
    q.enqueue({ n: 1 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await q.stop();
    expect(q.status()).toMatchObject({ pending: 1, running: false, sending: false });
  });

  it("refuses a file that is not a queue", () => {
    const path = queuePath();
    const { q } = queue(path, async () => {}, { autostart: false });
    q.enqueue({ n: 1 });
    expect(existsSync(path)).toBe(true);
    writeFileSync(path, '{"pending": "nope"}');
    expect(() => queue(path, async () => {})).toThrow("not a write queue file");
  });
});

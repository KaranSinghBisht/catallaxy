import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import type { EngineLog } from "../engine/ports";
import { describeError } from "./errors";

/**
 * A write queue kept in a file in the run's folder. `enqueue` saves the item and returns at once;
 * a single worker sends items strictly in order, retrying the one at the head with a growing
 * pause. An item that still fails after `maxAttempts` is moved to the file's `failed` list and
 * logged as an error, and the worker goes on with the next one. After a restart, a new queue on
 * the same file picks up where the old one stopped, so `send` must be safe to repeat.
 */

export interface QueueOptions<T> {
  /** The queue file, for example `runs/<run>/ens-queue.json`. */
  readonly path: string;
  /** Checks items on the way in and when the file is read back. */
  readonly schema: z.ZodType<T>;
  /** Sends one item. Throwing means "not sent"; it is retried. */
  readonly send: (item: T) => Promise<void>;
  readonly log: EngineLog;
  /** Fields that identify an item in log lines. */
  readonly describe?: (item: T) => Record<string, unknown>;
  /** Attempts before an item is moved to `failed`. Default 8 (about 2 minutes of pauses). */
  readonly maxAttempts?: number;
  /** The pause after the nth failed attempt. Default 1 s, 2 s, 4 s … at most 60 s. */
  readonly backoffMs?: (attempt: number) => number;
  /** For tests. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Start sending as soon as there is something to send. Default true. */
  readonly autostart?: boolean;
}

interface PendingEntry<T> {
  readonly seq: number;
  readonly item: T;
  attempts: number;
  lastError: string | null;
}

export interface FailedEntry {
  readonly seq: number;
  readonly item: unknown;
  readonly attempts: number;
  readonly error: string;
  readonly failedAt: string;
}

export interface QueueStatus {
  readonly pending: number;
  readonly failed: number;
  /** false before `start()` with `autostart: false`, after `stop()`, or after the worker crashed. */
  readonly running: boolean;
  readonly sending: boolean;
  /** The last error of the item at the head, if it has failed at least once. */
  readonly lastError: string | null;
}

const failedSchema = z.object({
  seq: z.number().int().nonnegative(),
  item: z.unknown(),
  attempts: z.number().int().nonnegative(),
  error: z.string(),
  failedAt: z.string(),
});

function fileSchema<T>(item: z.ZodType<T>) {
  return z.object({
    version: z.literal(1),
    nextSeq: z.number().int().nonnegative(),
    pending: z.array(
      z.object({
        seq: z.number().int().nonnegative(),
        item,
        attempts: z.number().int().nonnegative(),
        lastError: z.string().nullable(),
      }),
    ),
    failed: z.array(failedSchema),
  });
}

const defaultBackoff = (attempt: number): number => Math.min(1_000 * 2 ** (attempt - 1), 60_000);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    // Unref'd: a pause between retries never keeps the process alive. Unsent items stay in the file.
    setTimeout(resolve, ms).unref();
  });
}

export class DurableQueue<T> {
  private pending: PendingEntry<T>[] = [];
  private failed: FailedEntry[] = [];
  private nextSeq = 0;
  private running: boolean;
  private generation = 0;
  private worker: Promise<void> | null = null;
  private wake: (() => void) | null = null;

  constructor(private readonly options: QueueOptions<T>) {
    this.running = options.autostart ?? true;
    this.load();
    if (this.pending.length > 0) {
      options.log.info("write queue: resuming unsent writes", { path: options.path, pending: this.pending.length });
    }
    if (this.failed.length > 0) {
      options.log.warn("write queue: some writes failed for good; see the file's failed list", {
        path: options.path,
        failed: this.failed.length,
      });
    }
    if (this.running) this.kick();
  }

  /** Saves the item and returns; never throws. */
  enqueue(item: T): void {
    const seq = this.nextSeq++;
    const parsed = this.options.schema.safeParse(item);
    if (!parsed.success) {
      const error = `invalid item: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`;
      this.failed.push({ seq, item, attempts: 0, error, failedAt: new Date().toISOString() });
      this.options.log.error("write queue: refused an invalid item", { seq, error });
      this.save();
      return;
    }
    this.pending.push({ seq, item: parsed.data, attempts: 0, lastError: null });
    this.save();
    if (this.running) this.kick();
  }

  /** Starts sending (if the queue was made with `autostart: false` or stopped). */
  start(): void {
    this.running = true;
    this.kick();
  }

  /** Stops after the item being sent, or at once during a pause. Unsent items stay in the file. */
  async stop(): Promise<void> {
    this.running = false;
    this.wake?.();
    await this.idle();
  }

  /** At the deadline the persisted head belongs to the next worker, even if its receipt arrives later. */
  async drainAndStop(timeoutMs: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
    try {
      await Promise.race([this.idle(), deadline]);
    } finally {
      clearTimeout(timer);
      this.running = false;
      this.generation += 1;
      this.wake?.();
    }
  }

  /** Resolves when the worker has nothing left to do (or has stopped). */
  async idle(): Promise<void> {
    while (this.worker !== null) await this.worker;
  }

  status(): QueueStatus {
    return {
      pending: this.pending.length,
      failed: this.failed.length,
      running: this.running,
      sending: this.worker !== null,
      lastError: this.pending[0]?.lastError ?? null,
    };
  }

  failures(): readonly FailedEntry[] {
    return [...this.failed];
  }

  /** Puts every valid failed item back at the end of the queue. Returns how many. */
  retryFailed(): number {
    const keep: FailedEntry[] = [];
    let moved = 0;
    for (const entry of this.failed) {
      const parsed = this.options.schema.safeParse(entry.item);
      if (!parsed.success) {
        keep.push(entry);
        continue;
      }
      this.pending.push({ seq: entry.seq, item: parsed.data, attempts: 0, lastError: null });
      moved += 1;
    }
    this.failed = keep;
    this.save();
    if (this.running) this.kick();
    return moved;
  }

  private kick(): void {
    if (this.worker !== null || this.pending.length === 0) return;
    let crashed = false;
    this.worker = this.drain()
      .catch((error: unknown) => {
        crashed = true;
        this.running = false;
        this.options.log.error("write queue: the worker stopped unexpectedly; call start() to resume", { error: describeError(error) });
      })
      .finally(() => {
        this.worker = null;
        // Something enqueued while the worker was finishing: go again. Never loop on a crash.
        if (!crashed && this.running && this.pending.length > 0) this.kick();
      });
  }

  private async drain(): Promise<void> {
    const generation = this.generation;
    for (let head = this.pending[0]; this.running && generation === this.generation && head !== undefined; head = this.pending[0]) {
      try {
        await this.options.send(head.item);
        if (generation !== this.generation) return;
        this.pending.shift();
        this.save();
        if (head.attempts > 0) this.options.log.info("write queue: sent after retrying", { ...this.fields(head), attempts: head.attempts + 1 });
      } catch (error) {
        if (generation !== this.generation) return;
        await this.failedAttempt(head, describeError(error));
      }
    }
  }

  private async failedAttempt(head: PendingEntry<T>, error: string): Promise<void> {
    head.attempts += 1;
    head.lastError = error;
    const maxAttempts = this.options.maxAttempts ?? 8;
    if (head.attempts >= maxAttempts) {
      this.pending.shift();
      this.failed.push({ seq: head.seq, item: head.item, attempts: head.attempts, error, failedAt: new Date().toISOString() });
      this.options.log.error("write queue: giving up on a write; it is kept in the failed list", { ...this.fields(head), attempts: head.attempts, error });
      this.save();
      return;
    }
    const pause = (this.options.backoffMs ?? defaultBackoff)(head.attempts);
    this.options.log.warn("write queue: write failed; will retry", { ...this.fields(head), attempt: head.attempts, retryInMs: pause, error });
    this.save();
    await this.pause(pause);
  }

  private pause(ms: number): Promise<void> {
    const sleep = this.options.sleep ?? defaultSleep;
    const stopped = new Promise<void>((resolve) => {
      this.wake = resolve;
    });
    return Promise.race([sleep(ms), stopped]).finally(() => {
      this.wake = null;
    });
  }

  private fields(entry: PendingEntry<T>): Record<string, unknown> {
    return { seq: entry.seq, ...(this.options.describe?.(entry.item) ?? {}) };
  }

  private load(): void {
    const { path, schema } = this.options;
    if (!existsSync(path)) return;
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      throw new Error(`${path} is not a write queue file: ${describeError(error)}`);
    }
    const parsed = fileSchema(schema).safeParse(raw);
    if (!parsed.success) throw new Error(`${path} is not a write queue file: ${parsed.error.issues[0]?.message ?? "unknown shape"}`);
    this.pending = parsed.data.pending.map((entry) => ({ ...entry, item: entry.item as T }));
    this.failed = parsed.data.failed;
    this.nextSeq = parsed.data.nextSeq;
  }

  /** Writes the whole queue to a temporary file and renames it, so a crash never leaves half a file. */
  private save(): void {
    const { path, log } = this.options;
    const body = { version: 1, nextSeq: this.nextSeq, pending: this.pending, failed: this.failed };
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(`${path}.tmp`, `${JSON.stringify(body, null, 2)}\n`);
      renameSync(`${path}.tmp`, path);
    } catch (error) {
      log.error("write queue: could not save the queue file; unsent writes are only in memory", { path, error: describeError(error) });
    }
  }
}

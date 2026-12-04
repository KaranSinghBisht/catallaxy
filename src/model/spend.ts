import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

/**
 * Meters what the model calls cost and stops a run at its caps. Money is counted in whole
 * nano-dollars (billionths of a dollar) per token, so the sum is exact.
 */

export interface Price {
  /** Nano-dollars per token. */
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

/**
 * Claude Haiku 5.5 for prompts of 100K tokens or fewer: $0.10 in, $0.50 out per million tokens;
 * cache reads 0.1x and 5-minute cache writes 1.25x the input rate. From Anthropic's model
 * reference as bundled with Claude Code on Dec 4, 2026; re-check before a paid run.
 */
export const HAIKU_5_5: Price = { input: 100, output: 500, cacheRead: 10, cacheWrite: 125 };

export interface Usage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_input_tokens?: number | null;
  readonly cache_creation_input_tokens?: number | null;
}

export function costNano(usage: Usage, price: Price): number {
  return (
    usage.input_tokens * price.input +
    usage.output_tokens * price.output +
    (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
    (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite
  );
}

export const usd = (dollars: number): number => Math.round(dollars * 1_000_000_000);
export const formatUsd = (nano: number): string => `$${(nano / 1_000_000_000).toFixed(4)}`;

export interface SpendTotals {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly nano: number;
}

const NOTHING: SpendTotals = { calls: 0, inputTokens: 0, outputTokens: 0, nano: 0 };

export class SpendMeter {
  private run: SpendTotals = NOTHING;
  private readonly kinds = new Map<string, SpendTotals>();

  /**
   * @param maxRunNano the cap for this run
   * @param maxDayNano the cap for the day, across runs
   * @param spentTodayNano what earlier runs spent today
   * @param onCharge persists this charge and returns the shared total for today
   */
  constructor(
    private readonly price: Price,
    private readonly maxRunNano: number,
    private readonly maxDayNano: number,
    private spentTodayNano = 0,
    private readonly onCharge?: (chargeNano: number) => number,
  ) {}

  /** Records one call's usage under a label such as "wake" or "act". */
  charge(kind: string, usage: Usage): number {
    const nano = costNano(usage, this.price);
    const add = (totals: SpendTotals): SpendTotals => ({
      calls: totals.calls + 1,
      inputTokens: totals.inputTokens + usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      outputTokens: totals.outputTokens + usage.output_tokens,
      nano: totals.nano + nano,
    });
    this.run = add(this.run);
    this.kinds.set(kind, add(this.kinds.get(kind) ?? NOTHING));
    this.spentTodayNano = this.onCharge?.(nano) ?? this.spentTodayNano + nano;
    return nano;
  }

  get totals(): SpendTotals {
    return this.run;
  }

  get todayNano(): number {
    return this.spentTodayNano;
  }

  byKind(): Record<string, SpendTotals> {
    return Object.fromEntries(this.kinds);
  }

  /** Which cap has been reached, if any. */
  capReached(): "run" | "day" | null {
    if (this.run.nano >= this.maxRunNano) return "run";
    if (this.spentTodayNano >= this.maxDayNano) return "day";
    return null;
  }
}

const daySchema = z.object({ day: z.string(), nano: z.number().int().min(0) });

function readDay(path: string, day: string): number {
  if (!existsSync(path)) return 0;
  try {
    const saved = daySchema.parse(JSON.parse(readFileSync(path, "utf8")));
    return saved.day === day ? saved.nano : 0;
  } catch (error) {
    throw new Error(`the spend file ${path} is not readable; fix or delete it`, { cause: error });
  }
}

/** mkdir is exclusive across processes. Only the holder may read, add and replace the file. */
function lockDay(lock: string): void {
  const until = Date.now() + 5_000;
  const delay = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      mkdirSync(lock);
      return;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      if (Date.now() >= until) throw new Error(`spend lock ${lock} is busy; if the writer stopped, remove its lock directory`);
      Atomics.wait(delay, 0, 0, 10);
    }
  }
}

/** The day's spend in a small file, so the daily cap holds across runs. Days are UTC. */
export function daySpendFile(path: string, now?: Date): { spentToday: number; save: (chargeNano: number) => number } {
  const today = () => (now ?? new Date()).toISOString().slice(0, 10);
  const save = (chargeNano: number): number => {
    mkdirSync(dirname(path), { recursive: true });
    const lock = `${path}.lock`;
    lockDay(lock);
    try {
      const day = today();
      const nano = readDay(path, day) + chargeNano;
      const temporary = join(lock, "next.json");
      writeFileSync(temporary, `${JSON.stringify({ day, nano })}\n`);
      renameSync(temporary, path);
      return nano;
    } finally {
      rmSync(lock, { recursive: true });
    }
  };
  return { spentToday: readDay(path, today()), save };
}

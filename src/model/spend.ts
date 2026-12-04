import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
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
   * @param onCharge called after every charge with today's new total, to persist it
   */
  constructor(
    private readonly price: Price,
    private readonly maxRunNano: number,
    private readonly maxDayNano: number,
    private spentTodayNano = 0,
    private readonly onCharge: (todayNano: number) => void = () => undefined,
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
    this.spentTodayNano += nano;
    this.onCharge(this.spentTodayNano);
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

/** The day's spend in a small file, so the daily cap holds across runs. Days are UTC. */
export function daySpendFile(path: string, now: Date = new Date()): { spentToday: number; save: (nano: number) => void } {
  const day = now.toISOString().slice(0, 10);
  let spentToday = 0;
  if (existsSync(path)) {
    const saved = daySchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!saved.success) throw new Error(`the spend file ${path} is not readable; fix or delete it`);
    if (saved.data.day === day) spentToday = saved.data.nano;
  }
  const save = (nano: number): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify({ day, nano })}\n`);
  };
  return { spentToday, save };
}

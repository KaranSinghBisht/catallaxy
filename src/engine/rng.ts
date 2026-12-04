import { createHash } from "node:crypto";

/** A source of numbers in [0, 1). Births use it; auctions do not (ties are broken by a hash). */
export interface Rng {
  next(): number;
}

/** mulberry32: small, fast, and the same sequence for the same seed on every machine. */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    },
  };
}

/** Picks one item; throws on an empty list because the caller should have checked. */
export function pick<T>(items: readonly T[], rng: Rng): T {
  const item = items[Math.floor(rng.next() * items.length)];
  if (item === undefined) throw new Error("cannot pick from an empty list");
  return item;
}

/** A shuffled copy (Fisher–Yates), the same for the same generator state. */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Orders tied bidders. The paper breaks ties at random; a hash of public values gives the same
 * winner to anyone who replays the job.
 */
export function tieBreakKey(jobId: string, step: number, mindId: string): string {
  return sha256Hex(`${jobId}:${step}:${mindId}`);
}

/**
 * Money helpers. The engine never uses fractions of a tinybar: splits round toward zero and the
 * remainder stays with the house, so every job's balance changes sum to exactly zero.
 */

export const TINYBARS_PER_HBAR = 100_000_000;
export const BASIS_POINTS = 10_000;

export class MoneyError extends Error {
  override readonly name = "MoneyError";
}

export function assertTinybars(value: number, what = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${what} must be a whole number of tinybars, got ${value}`);
  }
  return value;
}

/** HBAR (the paper's unit of wealth) to tinybars. */
export function hbar(units: number): number {
  if (!Number.isFinite(units)) throw new MoneyError(`not a finite HBAR amount: ${units}`);
  return assertTinybars(Math.round(units * TINYBARS_PER_HBAR));
}

export function toHbar(tinybars: number): number {
  return assertTinybars(tinybars) / TINYBARS_PER_HBAR;
}

/** "0.32", "-1.44", "0.33333333": HBAR with trailing zeros trimmed. */
export function formatHbar(tinybars: number): string {
  const text = toHbar(tinybars).toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  return text === "-0" ? "0" : text;
}

/** Equal shares, rounded toward zero. `share * parts + remainder === total`. */
export function splitEvenly(total: number, parts: number): { share: number; remainder: number } {
  assertTinybars(total, "total");
  if (!Number.isInteger(parts) || parts <= 0) throw new MoneyError(`cannot split into ${parts} parts`);
  const remainder = total % parts;
  return { share: (total - remainder) / parts, remainder };
}

/** `amount * bp / 10,000`, rounded toward zero, without losing precision on large amounts. */
export function portionBp(amount: number, bp: number): number {
  assertTinybars(amount);
  if (!Number.isInteger(bp)) throw new MoneyError(`basis points must be whole, got ${bp}`);
  return assertTinybars(Number((BigInt(amount) * BigInt(bp)) / BigInt(BASIS_POINTS)));
}

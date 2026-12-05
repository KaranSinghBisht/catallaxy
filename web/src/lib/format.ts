/** Formatting and link building. Amounts are integer tinybars (1 HBAR = 100,000,000). */

export const TINYBARS_PER_HBAR = 100_000_000;
export const HASHSCAN_BASE = "https://hashscan.io";
export const MIRROR_BASES = {
  testnet: "https://testnet.mirrornode.hedera.com",
  mainnet: "https://mainnet.mirrornode.hedera.com",
} as const;

const scoreFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, roundingMode: "floor" });
const wholeFormat = new Intl.NumberFormat("en-US");

/** "1.25", "0.11", "-0.4": whole HBAR with thousands separators, 2 to 8 decimals with trailing zeros trimmed. */
export function formatHbar(tinybars: number, options: { sign?: boolean } = {}): string {
  const negative = tinybars < 0;
  const abs = Math.abs(Math.round(tinybars));
  const whole = Math.trunc(abs / TINYBARS_PER_HBAR);
  const fraction = String(abs % TINYBARS_PER_HBAR).padStart(8, "0").replace(/0+$/, "").padEnd(2, "0");
  const sign = negative ? "−" : options.sign === true && abs > 0 ? "+" : "";
  return `${sign}${wholeFormat.format(whole)}.${fraction}`;
}

/** Basis points as a score between 0 and 1: 9000 becomes "0.90". */
export function formatScore(basisPoints: number): string {
  return formatMean(basisPoints / 10_000);
}

/** A score from 0 to 1 (a mean of runs) to two decimals. */
export function formatMean(value: number): string {
  return scoreFormat.format(value);
}

/**
 * A mean over many jobs, to three decimals, as the run's strip, the board of runs and the write-ups print it.
 * A single job's score keeps two decimals rounded down (so 0.5999 never reads as a pass); a mean has no pass mark,
 * and at two decimals rounded down 0.447 and 0.487 would read as 0.44 and 0.48.
 */
export function formatMeanOfJobs(value: number): string {
  return value.toFixed(3);
}

export const PASS_BP = 6_000;

const ACCOUNT = /^\d+\.\d+\.\d+$/;
const TRANSACTION = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/;

export function isAccountId(value: string): boolean {
  return ACCOUNT.test(value);
}

export function accountUrl(network: string, account: string): string | null {
  return ACCOUNT.test(account) ? `${HASHSCAN_BASE}/${network}/account/${account}` : null;
}

export function topicUrl(network: string, topic: string): string | null {
  return ACCOUNT.test(topic) ? `${HASHSCAN_BASE}/${network}/topic/${topic}` : null;
}

/** HashScan wants "0.0.123-1700000000-123456789" for a transaction ID. */
export function transactionUrl(network: string, transaction: string): string | null {
  const match = TRANSACTION.exec(transaction);
  if (match === null) return null;
  return `${HASHSCAN_BASE}/${network}/transaction/${match[1]}-${match[2]}-${match[3]}`;
}

/** A transaction ID shortened for a link label: the payer's last digits and the seconds. */
export function shortTransaction(transaction: string): string {
  const match = TRANSACTION.exec(transaction);
  return match === null ? transaction : `${match[1]?.split(".").at(-1) ?? ""}@${match[2] ?? ""}`;
}

/** The tool input or output as text for a <pre>: JSON is indented, anything else is shown as it is. */
export function prettyText(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value, null, 2) ?? "";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

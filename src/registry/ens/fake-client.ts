import type { Hex } from "viem";
import type { EnsClient } from "./client";
import type { RecordKeys, RecordValues } from "./records";

interface StoredName {
  readonly texts: Map<string, string>;
  readonly coins: Map<string, Hex>;
}

/**
 * ENS in memory, for tests: registrations, text and address records, and a counter of
 * transactions. `failWrites(n)` makes the next n transactions fail, as a Sepolia outage would.
 */
export class FakeEnsClient implements EnsClient {
  readonly labels: string[] = [];
  readonly names = new Map<string, StoredName>();
  /** Each label's owner: an address, or "writer" when it was registered without one. */
  readonly owners = new Map<string, string>();
  transactions = 0;
  private failures = 0;

  constructor(readonly parent: string) {}

  failWrites(count: number): void {
    this.failures = count;
  }

  async ensureSubname(label: string, owner: Hex | null = null): Promise<Hex | null> {
    if (this.labels.includes(label)) return null;
    this.send("register");
    this.labels.push(label);
    this.owners.set(label, owner ?? "writer");
    return this.hash();
  }

  async readRecords(name: string, keys: RecordKeys): Promise<RecordValues> {
    const stored = this.names.get(name);
    const texts: Record<string, string> = {};
    for (const key of keys.texts) texts[key] = stored?.texts.get(key) ?? "";
    const coins: Record<string, Hex> = {};
    for (const coin of keys.coins) coins[coin.toString()] = stored?.coins.get(coin.toString()) ?? "0x";
    return { texts, coins };
  }

  async writeRecords(name: string, values: RecordValues): Promise<Hex> {
    this.send("records");
    const stored = this.names.get(name) ?? { texts: new Map<string, string>(), coins: new Map<string, Hex>() };
    for (const [key, value] of Object.entries(values.texts)) stored.texts.set(key, value);
    for (const [coin, value] of Object.entries(values.coins)) stored.coins.set(coin, value);
    this.names.set(name, stored);
    return this.hash();
  }

  async listLabels(): Promise<readonly string[]> {
    return [...this.labels];
  }

  private send(what: string): void {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error(`fake Sepolia is down (${what})`);
    }
    this.transactions += 1;
  }

  private hash(): Hex {
    return `0x${this.transactions.toString(16).padStart(64, "0")}`;
  }
}

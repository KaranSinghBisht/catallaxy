import type { IndexEntry } from "./schemas";

/**
 * The order the home page lists runs in: runs played by the model before scripted pipeline tests, mainnet before
 * testnet, then the latest name first (run-10 after run-9). The index itself stays sorted by name.
 */
export function displayOrder(entries: readonly IndexEntry[]): IndexEntry[] {
  const rank = (entry: IndexEntry): number => (entry.model === "scripted" ? 2 : 0) + (entry.network === "mainnet" ? 0 : 1);
  return [...entries].sort((a, b) => rank(a) - rank(b) || b.name.localeCompare(a.name, "en", { numeric: true }));
}

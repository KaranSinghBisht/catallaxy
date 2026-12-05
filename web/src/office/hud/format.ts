import type { Phase } from "../timeline/now";
import { HASHSCAN_BASE, PASS_BP, TINYBARS_PER_HBAR, transactionUrl } from "../../lib/format";

/** Formatting for the panels over the office. Amounts arrive as tinybars, scores as basis points. */

/** The job families, by the letter the run's job files carry. */
export const FAMILY_NAME: Readonly<Record<string, string>> = {
  A: "vetting",
  B: "execution",
  C: "placing cash",
  D: "position review",
  E: "depth question",
  F: "guarded move",
  G: "liquidity",
};

export const familyName = (letter: string): string => FAMILY_NAME[letter] ?? "job";

const hbarFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/** Tinybars as HBAR with 2 to 4 decimals: 11,000,000 is "0.11" and 12,345,678 is "0.1235". */
export function hbar(tinybars: number, options: { readonly sign?: boolean } = {}): string {
  const text = hbarFormat.format(Math.abs(tinybars) / TINYBARS_PER_HBAR);
  if (/^0\.0+$/.test(text)) return text;
  const sign = tinybars < 0 ? "−" : options.sign === true && tinybars > 0 ? "+" : "";
  return `${sign}${text}`;
}

/** Replay seconds as m:ss. */
export function clock(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Seconds as minutes rounded to the half, for "1½ min": never less than "½". */
export function halfMinutes(seconds: number): string {
  const halves = Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 30)) : 1;
  const whole = Math.floor(halves / 2);
  return `${whole === 0 ? "" : whole}${halves % 2 === 1 ? "½" : ""}`;
}

const DASHED_TRANSACTION = /^\d+\.\d+\.\d+-\d+-\d+$/;
const EVM_HASH = /^0x[0-9a-fA-F]{64}$/;

/** A HashScan page for a transaction given as 0.0.5@1700000000.1, 0.0.5-1700000000-1 or an EVM hash. */
export function hashscanTxUrl(network: string, id: string): string | null {
  if (DASHED_TRANSACTION.test(id) || EVM_HASH.test(id)) return `${HASHSCAN_BASE}/${network}/transaction/${id}`;
  return transactionUrl(network, id);
}

export type Tone = "good" | "bad" | "neutral";

/** A vetting's approve and a review's keep are good news; reject and exit bad; everything else neutral. */
export function decisionTone(decision: string): Tone {
  if (decision === "approve" || decision === "keep") return "good";
  return decision === "reject" || decision === "exit" ? "bad" : "neutral";
}

export const passed = (scoreBp: number): boolean => scoreBp >= PASS_BP;

const PHASE_LABEL: Readonly<Record<Phase, string>> = {
  brief: "The brief lands",
  wake: "Asking every mind",
  bid: "Bidding",
  act: "Acting",
  score: "The checker scores",
  settle: "Settling on Hedera",
  rent: "Rent day",
  lifecycle: "Bankruptcies and births",
  gap: "Next job",
};

export const phaseLabel = (phase: Phase): string => PHASE_LABEL[phase];

/** "0x5966…818e": the start and end of a long identifier. */
export function middle(text: string, head = 6, tail = 4): string {
  return text.length <= head + tail + 1 ? text : `${text.slice(0, head)}…${text.slice(-tail)}`;
}

/** Why the engine created a mind, as its birth record says. */
export const BIRTH_REASON: Readonly<Record<string, string>> = {
  bankruptcy: "to fill a bankrupt mind's place",
  role_refill: "because its role had no one left",
  periodic: "in the periodic round of births",
};

export const birthReason = (reason: string): string => BIRTH_REASON[reason] ?? reason;

const METHOD_TEXT: Readonly<Record<string, string>> = {
  seed: "seeded from the starting strategy",
  mutate: "mutated from its parent's strategy",
  amend: "amended from its parent's strategy",
};

export const methodText = (method: string): string => METHOD_TEXT[method] ?? method;

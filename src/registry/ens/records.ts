import type { Hex } from "viem";
import type { MindRecord } from "../../engine/ports";
import { mindRecordSchema } from "../mind-record";
import {
  caip10,
  fromCaip10,
  fullName,
  hederaCoinType,
  labelFor,
  longZeroAddress,
  parentName,
  serviceNamespace,
  type HederaNetwork,
} from "./names";

/**
 * How a mind's public record maps onto ENS records, and back. Pure functions, no network.
 *
 * Text records (ENSIP-5) under this project's namespace, e.g. "eth.catallaxy.role", hold every
 * field of the record. Standard keys are written only where we meet their meaning:
 * - `description` (ENSIP-5): one line about the mind.
 * - `agent-context` (ENSIP-26, draft): what the agent is and how to reach it (it has no endpoint).
 * - `agent-endpoint[web]` (ENSIP-26, draft): only if the caller gives a human-facing page for it.
 * - The address for Hedera's EVM coin type (ENSIP-9/11), only while the account exists: a deleted
 *   account cannot receive anything, so a bankrupt mind's address record is cleared. The account
 *   ID itself stays in the `<namespace>.account` text record for the family tree.
 */

export const FIELDS = ["account", "serial", "role", "status", "bid", "generation", "parent", "method", "genome-hash"] as const;
export type Field = (typeof FIELDS)[number];

export const DESCRIPTION = "description";
export const AGENT_CONTEXT = "agent-context";
export const AGENT_WEB = "agent-endpoint[web]";

export interface LayoutOptions {
  /** The name the minds live under, e.g. "train.catallaxy.eth". */
  readonly parent: string;
  readonly hederaNetwork: HederaNetwork;
  /** The Hedera topic that carries births and deaths, named in `agent-context`. */
  readonly lineageTopic?: string;
  /** A human-facing page for a mind; written as `agent-endpoint[web]` only if given. */
  readonly agentWebUrl?: (mindId: string) => string;
}

export interface RecordLayout extends LayoutOptions {
  readonly namespace: string;
  readonly coinType: bigint;
}

/** Text values by key and address values (hex bytes, "0x" when empty) by coin type in decimal. */
export interface RecordValues {
  readonly texts: Readonly<Record<string, string>>;
  readonly coins: Readonly<Record<string, Hex>>;
}

export interface RecordKeys {
  readonly texts: readonly string[];
  readonly coins: readonly bigint[];
}

export function layoutFor(options: LayoutOptions): RecordLayout {
  const parent = parentName(options.parent);
  return { ...options, parent, namespace: serviceNamespace(parent), coinType: hederaCoinType(options.hederaNetwork) };
}

export const fieldKey = (layout: RecordLayout, field: Field): string => `${layout.namespace}.${field}`;

/** The keys `encodeMind` writes, so a reader can fetch exactly those. */
export function keysOf(layout: RecordLayout): RecordKeys {
  const texts = [...FIELDS.map((field) => fieldKey(layout, field)), DESCRIPTION, AGENT_CONTEXT];
  if (layout.agentWebUrl !== undefined) texts.push(AGENT_WEB);
  return { texts, coins: [layout.coinType] };
}

/** The keys restoring a record needs. */
export const fieldKeysOf = (layout: RecordLayout): RecordKeys => ({
  texts: FIELDS.map((field) => fieldKey(layout, field)),
  coins: [],
});

function describe(record: MindRecord): string {
  const origin = record.parent === null ? "a founding mind" : `born by ${record.method} from ${record.parent}`;
  return `Catallaxy mind ${record.id}: ${record.role}, generation ${record.generation}, ${origin}. ${record.status === "alive" ? "Alive" : "Bankrupt"}.`;
}

function agentContext(record: MindRecord, layout: RecordLayout): string {
  const name = fullName(labelFor(record.id), layout.parent);
  const parent = record.parent === null ? "none (a founding mind)" : fullName(labelFor(record.parent), layout.parent);
  const lines = [
    `# ${name}`,
    "",
    "A mind in Catallaxy: LLM agents with Hedera accounts that bid for each step of a job, pay one another, go bankrupt and reproduce (an implementation of the paper \"Economy of Minds\").",
    "",
    `- Role: ${record.role}`,
    `- Generation ${record.generation}; birth method: ${record.method}; parent: ${parent}`,
    `- Hedera account: ${caip10(layout.hederaNetwork, record.account)}`,
    `- Prompt hash (SHA-256): ${record.genomeHash}`,
    `- Status and bid: the ${layout.namespace}.status and ${layout.namespace}.bid text records on this name`,
  ];
  if (layout.lineageTopic !== undefined) lines.push(`- Births and deaths: Hedera ${layout.hederaNetwork} topic ${layout.lineageTopic}`);
  lines.push("", "It acts only inside Catallaxy's auctions; it takes no requests from outside.");
  return lines.join("\n");
}

/** Every record value a mind's name should hold. */
export function encodeMind(record: MindRecord, layout: RecordLayout): RecordValues {
  const key = (field: Field): string => fieldKey(layout, field);
  const texts: Record<string, string> = {
    [key("account")]: caip10(layout.hederaNetwork, record.account),
    [key("serial")]: String(record.serial),
    [key("role")]: record.role,
    [key("status")]: record.status,
    [key("bid")]: record.bid === null ? "" : String(record.bid),
    [key("generation")]: String(record.generation),
    [key("parent")]: record.parent === null ? "" : fullName(labelFor(record.parent), layout.parent),
    [key("method")]: record.method,
    [key("genome-hash")]: record.genomeHash,
    [DESCRIPTION]: describe(record),
    [AGENT_CONTEXT]: agentContext(record, layout),
  };
  if (layout.agentWebUrl !== undefined) texts[AGENT_WEB] = layout.agentWebUrl(record.id);
  const address: Hex = record.status === "alive" ? longZeroAddress(record.account) : "0x";
  return { texts, coins: { [layout.coinType.toString()]: address } };
}

/** The values in `desired` that differ from `current`; missing current values count as empty. */
export function changedValues(current: RecordValues, desired: RecordValues): RecordValues {
  const texts: Record<string, string> = {};
  for (const [key, value] of Object.entries(desired.texts)) {
    if ((current.texts[key] ?? "") !== value) texts[key] = value;
  }
  const coins: Record<string, Hex> = {};
  for (const [coin, value] of Object.entries(desired.coins)) {
    if ((current.coins[coin] ?? "0x").toLowerCase() !== value.toLowerCase()) coins[coin] = value;
  }
  return { texts, coins };
}

export const isEmpty = (values: RecordValues): boolean =>
  Object.keys(values.texts).length === 0 && Object.keys(values.coins).length === 0;

export type Decoded = { readonly ok: true; readonly record: MindRecord } | { readonly ok: false; readonly reason: string };

const integer = (text: string | undefined): number => (text !== undefined && /^\d+$/.test(text) ? Number(text) : Number.NaN);

/** Rebuilds a mind's record from its label and text records; says why if they do not make one. */
export function decodeMind(label: string, texts: Readonly<Record<string, string>>, layout: RecordLayout): Decoded {
  const value = (field: Field): string => texts[fieldKey(layout, field)] ?? "";
  const account = fromCaip10(layout.hederaNetwork, value("account"));
  if (account === null) return { ok: false, reason: `no Hedera ${layout.hederaNetwork} account in ${fieldKey(layout, "account")}` };
  const parentText = value("parent");
  const suffix = `.${layout.parent}`;
  if (parentText !== "" && !parentText.endsWith(suffix)) return { ok: false, reason: `parent ${parentText} is not under ${layout.parent}` };
  const candidate = {
    id: label,
    account,
    serial: integer(value("serial")),
    role: value("role"),
    status: value("status"),
    bid: value("bid") === "" ? null : integer(value("bid")),
    generation: integer(value("generation")),
    parent: parentText === "" ? null : parentText.slice(0, -suffix.length),
    method: value("method"),
    genomeHash: value("genome-hash"),
  };
  const parsed = mindRecordSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, record: parsed.data };
  const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  return { ok: false, reason: problems.join("; ") };
}

import { coinTypeOf, DEFAULT_SEPOLIA_RPC, fieldKey, FIELDS, parseCaip10, type Field, type HederaNetwork } from "./ens";

/**
 * Resolving a mind's ENS name, live: the records the ENS app shows, read through the Universal
 * Resolver on Sepolia. Nothing is guessed: a record the name does not hold is shown as missing.
 */

/** What a lookup needs from the chain. The default reads Sepolia with viem (`viemReader.ts`). */
export interface NameReader {
  /** The name in ENS's normalized form; throws if it has none. */
  normalize(name: string): string;
  text(name: string, key: string): Promise<string | null>;
  address(name: string, coinType: bigint): Promise<string | null>;
}

export interface ResolvedName {
  readonly name: string;
  readonly network: HederaNetwork;
  /** The Hedera account the name points to. */
  readonly account: string;
  readonly role: string;
  readonly status: "alive" | "bankrupt";
  readonly serial: number | null;
  readonly generation: number | null;
  /** The mind's last bid in tinybars, or null before its first. */
  readonly bid: number | null;
  /** The parent's full name, or null for a starting mind. */
  readonly parent: string | null;
  readonly method: string | null;
  readonly genomeHash: string | null;
  readonly description: string | null;
  /** The address record for Hedera's EVM chain; cleared when a mind goes bankrupt. */
  readonly evmAddress: string | null;
}

export type NameResult =
  | { readonly status: "resolved"; readonly record: ResolvedName }
  | { readonly status: "not-found"; readonly name: string }
  | { readonly status: "not-a-mind"; readonly name: string; readonly reason: string }
  | { readonly status: "unreachable"; readonly name: string; readonly reason: string };

/** True for something shaped like an ENS name: labels of letters, digits and hyphens joined by dots. */
export function looksLikeName(input: string): boolean {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(input.trim().toLowerCase());
}

type Fields = Readonly<Record<Field, string | null>>;

const integer = (text: string | null): number | null => (text !== null && /^\d+$/.test(text) ? Number(text) : null);

/** The records as a mind, or the reason they do not make one. */
function toMind(name: string, fields: Fields, extra: { description: string | null; evmAddress: string | null }): ResolvedName | string {
  const located = parseCaip10(fields.account ?? "");
  if (located === null) return `its account record is not a Hedera account: "${fields.account ?? ""}"`;
  const { status, role } = fields;
  if (status !== "alive" && status !== "bankrupt") return `its status record is "${status ?? ""}", not alive or bankrupt`;
  if (role === null || role === "") return "it has no role record";
  return {
    name,
    ...located,
    role,
    status,
    serial: integer(fields.serial),
    generation: integer(fields.generation),
    bid: integer(fields.bid),
    parent: fields.parent === null || fields.parent === "" ? null : fields.parent,
    method: fields.method,
    genomeHash: fields["genome-hash"],
    ...extra,
  };
}

/** One line, with any URL removed: an endpoint's URL can carry a key. */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return "the lookup failed";
  const line = (error.message.split("\n")[0] ?? "").replace(/https?:\/\/\S+/g, "<url>").trim().slice(0, 200);
  return line === "" ? error.name : line;
}

let shared: Promise<NameReader> | null = null;

function defaultReader(): Promise<NameReader> {
  const configured: unknown = import.meta.env.VITE_SEPOLIA_RPC_URL;
  const url = typeof configured === "string" && configured.startsWith("https://") ? configured : DEFAULT_SEPOLIA_RPC;
  shared ??= import("./viemReader").then(({ viemReader }) => viemReader(url));
  return shared;
}

async function lookUp(reader: NameReader, name: string): Promise<NameResult> {
  const values = await Promise.all(FIELDS.map((field) => reader.text(name, fieldKey(name, field))));
  const fields = Object.fromEntries(FIELDS.map((field, index) => [field, values[index] ?? null])) as Fields;
  if (fields.account === null) return { status: "not-found", name };
  const located = parseCaip10(fields.account);
  const [description, evmAddress] = await Promise.all([
    reader.text(name, "description"),
    located === null ? Promise.resolve(null) : reader.address(name, coinTypeOf(located.network)),
  ]);
  const mind = toMind(name, fields, { description, evmAddress });
  return typeof mind === "string" ? { status: "not-a-mind", name, reason: mind } : { status: "resolved", record: mind };
}

export async function resolveName(input: string, reader?: NameReader): Promise<NameResult> {
  const typed = input.trim().toLowerCase();
  try {
    const use = reader ?? (await defaultReader());
    let name: string;
    try {
      name = use.normalize(typed);
    } catch {
      return { status: "not-a-mind", name: typed, reason: "it is not a valid ENS name" };
    }
    return await lookUp(use, name);
  } catch (error) {
    shared = null;
    return { status: "unreachable", name: typed, reason: describeFailure(error) };
  }
}

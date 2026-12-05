/**
 * One line for what a tool did, worked out from its recorded output, for a bubble on the floor: "A50LP: pause
 * key · no freeze, wipe or KYC key", "2 HBAR → 28,490,123 units on V2". Never invents anything: a field the
 * output lacks is left out, and output that isn't the expected JSON is shown as it is.
 */

type Json = Record<string, unknown>;

export interface Summary {
  readonly text: string;
  /** The HashScan id of a transaction the tool sent, if its output names one. */
  readonly transaction: string | null;
}

const MAX = 120;

const clip = (text: string, max = MAX): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

function parse(output: string): Json | null {
  try {
    const value: unknown = JSON.parse(output);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Json)
      : null;
  } catch {
    return null;
  }
}

const str = (value: unknown): string | null =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : null;
const num = (value: unknown): number | null => {
  const text = str(value);
  const parsed = text === null ? Number.NaN : Number(text);
  return Number.isFinite(parsed) ? parsed : null;
};
const grouped = (value: number): string =>
  value.toLocaleString("en-US", { maximumFractionDigits: 2 });
const hbar = (tinybars: unknown): string | null => {
  const value = num(tinybars);
  return value === null ? null : `${grouped(value / 100_000_000)} HBAR`;
};
const pct = (value: unknown): string | null => {
  const parsed = num(value);
  return parsed === null ? null : `${parsed > 0 ? "+" : ""}${grouped(parsed)}%`;
};

const RISKY_KEYS = ["freeze", "wipe", "pause", "kyc"] as const;
const KEY_NAME: Readonly<Record<(typeof RISKY_KEYS)[number], string>> = { freeze: "freeze", wipe: "wipe", pause: "pause", kyc: "KYC" };

/** "a", "a or b", "a, b or c". */
function list(words: readonly string[], conjunction: "and" | "or"): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} ${conjunction} ${words.at(-1) ?? ""}`;
}

function powers(out: Json): string {
  const name = str(out["symbol"]) ?? str(out["token"]) ?? "token";
  const known = RISKY_KEYS.filter((key) => `${key}_key` in out);
  if (known.length === 0) return `${name}: token read`;
  const hasKey = (key: (typeof RISKY_KEYS)[number]): boolean => out[`${key}_key`] !== null;
  const set = known.filter(hasKey).map((key) => KEY_NAME[key]);
  const unset = known.filter((key) => !hasKey(key)).map((key) => KEY_NAME[key]);
  if (set.length === 0) return `${name}: no ${list(unset, "or")} key`;
  const rest = unset.length > 0 ? ` · no ${list(unset, "or")} key` : "";
  return `${name}: ${list(set, "and")} key${set.length > 1 ? "s" : ""}${rest}`;
}

function holders(out: Json): string {
  const top = Array.isArray(out["top"])
    ? (out["top"][0] as Json | undefined)
    : undefined;
  const share = top === undefined ? null : num(top["pct"]);
  const count = num(out["holders_with_1pct_or_more"]);
  const parts = [
    share === null ? null : `top holder ${grouped(share)}%`,
    count === null ? null : `${count} holding 1% or more`,
  ];
  return parts.filter((part) => part !== null).join(" · ") || "holders read";
}

function priceMove(drop: number): string {
  if (drop === 0) return "price unchanged";
  return drop > 0 ? `price −${grouped(drop)}%` : `price +${grouped(-drop)}%`;
}

function history(out: Json): string {
  const drop = num(out["price_drop_pct"]);
  const drain = num(out["hbar_drain_pct"]);
  const parts = [
    drop === null ? null : priceMove(drop),
    drain === null ? null : `HBAR drained ${grouped(drain)}%`,
  ];
  return parts.filter((part) => part !== null).join(" · ") || "history read";
}

function feed(out: Json): string {
  const symbol = str(out["symbol"]) ?? "token";
  const gap = pct(out["gap_pct"]);
  return gap === null
    ? `${symbol}: Chainlink price read`
    : `${symbol}: oracle vs pool ${gap}`;
}

function depth(out: Json, input: Json): string {
  const units = num(out["tokens_out"]);
  const venue = str(out["venue"])?.toUpperCase() ?? "";
  const hbarIn =
    hbar(out["hbar_in_tinybars"]) ??
    (num(input["hbar"]) === null
      ? "HBAR"
      : `${grouped(num(input["hbar"]) ?? 0)} HBAR`);
  return units === null
    ? `depth read on ${venue}`
    : `${hbarIn} → ${grouped(units)} units on ${venue}`;
}

function yields(out: Json): string {
  const pools = Array.isArray(out["pools"]) ? (out["pools"] as Json[]) : [];
  const best = pools[0];
  if (best === undefined) return "no pools listed";
  const apy = num(best["apy_pct"]);
  return `${pools.length} pools · best ${apy === null ? "?" : grouped(apy)}% (${str(best["project"]) ?? "?"} ${str(best["symbol"]) ?? ""})`.trim();
}

function swap(out: Json, input: Json): string {
  const units = num(out["tokens_out"]);
  const spent =
    hbar(out["hbar_in_tinybars"]) ?? `${str(input["hbar"]) ?? "?"} HBAR`;
  const venue = str(out["venue"])?.toUpperCase() ?? "";
  return `swapped ${spent} → ${units === null ? "?" : grouped(units)} units on ${venue}`;
}

function liquidity(out: Json): string {
  const op = str(out["op"]) ?? "liquidity";
  if (op === "show")
    return `pool holds ${hbar(out["pool_hbar_tinybars"]) ?? "?"}`;
  const amount = hbar(out["hbar_tinybars"]) ?? hbar(out["hbar_in_tinybars"]);
  return amount === null
    ? `liquidity: ${op}`
    : `${op === "add" ? "added" : op === "remove" ? "removed" : op} ${amount}`;
}

function schedule(out: Json): string {
  const op = str(out["op"]) ?? "schedule";
  if (op === "show") {
    const moves = Array.isArray(out["moves"]) ? out["moves"].length : 0;
    return moves === 0 ? "no scheduled moves" : `${moves} scheduled move${moves === 1 ? "" : "s"}`;
  }
  const amount = num(out["hbar"]);
  const what = amount === null ? "a move" : `${grouped(amount)} HBAR`;
  if (op === "propose")
    return `scheduled ${what}, runs when ${str(out["runs_when"]) ?? "signed"}`;
  return `${op === "cancel" ? "cancelled" : op === "approve" ? "approved" : op} ${what}`;
}

const BY_ROLE: Readonly<Record<string, (out: Json, input: Json) => string>> = {
  powers,
  holders,
  history,
  feed,
  depth,
  yields,
  swap,
  liquidity,
  schedule,
  calc: (out) => `= ${str(out["value"]) ?? "?"}`,
};

function memo(input: Json): string {
  const decision = str(input["decision"]) ?? "memo";
  return `memo: ${decision}`;
}

export function summarize(
  role: string,
  input: unknown,
  output: string,
  ok: boolean,
): Summary {
  const out = parse(output);
  const transaction = out === null ? null : str(out["transaction"]);
  if (!ok)
    return {
      text: clip(`failed: ${str(out?.["error"]) ?? output}`),
      transaction: null,
    };
  const args =
    typeof input === "object" && input !== null ? (input as Json) : {};
  if (role === "reporter") return { text: memo(args), transaction };
  const describe = BY_ROLE[role];
  if (out === null || describe === undefined)
    return { text: clip(output.replace(/\s+/g, " ")), transaction };
  return { text: clip(describe(out, args)), transaction };
}

import { balanceOf } from "../engine/ledger";
import { formatHbar } from "../engine/money";
import type { Transfer } from "../engine/settlement";
import { HOUSE, type MindId } from "../engine/types";
import type { JobBook } from "./findings";
import type { Replay } from "./replay";
import type { ChainReader } from "./source";

/**
 * The replay against the chain: each settlement and rent transfer it derives against the
 * transaction the result message names, and every mind's balance at the end. The house pays every
 * fee, so its legs are not compared; only the minds' amounts are.
 */

export interface BalanceRow {
  readonly mind: MindId;
  readonly account: string;
  readonly alive: boolean;
  /** Tinybars the replay ends with; null for a dead mind. */
  readonly replay: number | null;
  readonly chain: number | null;
  readonly deleted: boolean | null;
  readonly ok: boolean;
}

/** Each mind's net amount in a transfer, by its account on the chain. */
function derivedLegs(transfer: Transfer, accounts: ReadonlyMap<MindId, string>, book: JobBook): Map<string, number> {
  const legs = new Map<string, number>();
  for (const leg of transfer) {
    if (leg.account === HOUSE) continue;
    const account = accounts.get(leg.account);
    if (account === undefined) book.mismatch(`${leg.account} is in a transfer but has no account in its birth message`);
    else legs.set(account, (legs.get(account) ?? 0) + leg.amount);
  }
  return legs;
}

async function checkTransfer(id: string, transfer: Transfer, replay: Replay, reader: ChainReader, book: JobBook): Promise<void> {
  const chain = await reader.transaction(id);
  if (chain === null) {
    book.mismatch(`transaction ${id} is not on the chain`);
    return;
  }
  if (chain.status !== "SUCCESS") book.mismatch(`transaction ${id} did not succeed on the chain (${chain.status})`);
  const ours = new Set(replay.state.accounts.values());
  const mindOf = new Map([...replay.state.accounts].map(([mind, account]) => [account, mind]));
  const expected = derivedLegs(transfer, replay.state.accounts, book);
  const actual = new Map<string, number>();
  for (const leg of chain.legs) if (ours.has(leg.account)) actual.set(leg.account, (actual.get(leg.account) ?? 0) + leg.amount);
  for (const account of new Set([...expected.keys(), ...actual.keys()])) {
    const want = expected.get(account) ?? 0;
    const got = actual.get(account) ?? 0;
    if (want !== got) book.mismatch(`transaction ${id}: ${mindOf.get(account) ?? "?"} (${account}) moved ${formatHbar(got)} HBAR; the replay derives ${formatHbar(want)}`);
  }
}

/** (a) Every training job's derived transfers against the transactions its result names, in order. */
export async function checkSettlements(replay: Replay, reader: ChainReader): Promise<void> {
  for (const row of replay.rows) {
    if (row.mode === "test") continue;
    const book = replay.findings.of(row.jobId);
    const derived = [...row.settlement, ...row.rent];
    for (const [index, id] of row.tx.slice(0, derived.length).entries()) {
      const transfer = derived[index];
      if (transfer !== undefined) await checkTransfer(id, transfer, replay, reader, book);
    }
  }
}

async function balanceRow(mind: MindId, alive: boolean, replay: Replay, reader: ChainReader): Promise<BalanceRow> {
  const account = replay.state.accounts.get(mind) ?? "?";
  const seen = account === "?" ? null : await reader.account(account);
  const expected = alive ? balanceOf(replay.state.ledger, mind) : null;
  const ok = alive ? seen !== null && !seen.deleted && seen.balance === expected : seen === null || seen.deleted;
  return { mind, account, alive, replay: expected, chain: seen?.balance ?? null, deleted: seen?.deleted ?? null, ok };
}

/** (b) Every living mind's balance on the chain against the replay's; every dead mind's account deleted. */
export async function checkBalances(replay: Replay, reader: ChainReader): Promise<BalanceRow[]> {
  if (replay.stoppedAt !== null) {
    replay.findings.note(null, `balances are not compared: the replay stopped at ${replay.stoppedAt}`);
    return [];
  }
  if (replay.open.length > 0) replay.findings.note(null, `${replay.open.join(", ")} is still open: if it is being played now, balances may be moving`);
  const rows: BalanceRow[] = [];
  for (const mind of replay.state.minds) rows.push(await balanceRow(mind.id, true, replay, reader));
  for (const mind of replay.state.dead) rows.push(await balanceRow(mind.id, false, replay, reader));
  for (const row of rows.filter((item) => !item.ok)) {
    const seen = row.chain === null ? "no account" : `${formatHbar(row.chain)} HBAR${row.deleted === true ? ", deleted" : ""}`;
    const want = row.alive ? `${formatHbar(row.replay ?? 0)} HBAR` : "a deleted account";
    replay.findings.mismatch(null, `${row.mind} (${row.account}): the chain shows ${seen}; the replay expects ${want}`);
  }
  return rows;
}

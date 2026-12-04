import { mirrorBalance, waitForMirror } from "../chain/mirror";
import type { Network } from "../chain/client";
import type { DeskJob } from "../desk/types";
import type { EconomyState, JobRecord } from "../engine/economy";
import { balanceOf } from "../engine/ledger";
import { formatHbar } from "../engine/money";
import { HOUSE } from "../engine/types";
import { formatUsd, type SpendMeter } from "../model/spend";
import type { Run } from "./assemble";

/** What the run commands print and check. */

export const say = (line: string): void => void process.stdout.write(`${line}\n`);

export function jobLine(job: DeskJob, record: JobRecord, minds: number, meter: SpendMeter | null): string {
  const path = record.evidence.map((item) => `${item.role}${item.ok ? "" : "✗"}`).join(" → ") || "(nobody acted)";
  const spend = meter === null ? "" : ` | spent ${formatUsd(meter.totals.nano)}`;
  const label = record.mode === "train" ? `#${record.number}` : "test";
  return `${label} ${job.id} [${job.family}] ${path} | ${record.end} | score ${(record.verdict.scoreBp / 10_000).toFixed(2)}${record.void ? " | VOID" : ""} | deaths ${record.deaths.length} births ${record.births.length} | minds ${minds}${spend}`;
}

export interface BalanceCheck {
  readonly mind: string;
  readonly account: string;
  readonly ledger: number;
  readonly network: number | null;
}

/** Compares every living mind's balance on the network with the engine's ledger. */
export async function checkBalances(run: Run, state: EconomyState, network: Network): Promise<{ equal: boolean; rows: BalanceCheck[] }> {
  const rows: BalanceCheck[] = [];
  for (const mind of state.minds) {
    const expected = balanceOf(state.ledger, mind.id);
    const account = run.chain.accountOf(mind.id).toString();
    // The mirror node trails the network by a few seconds, so wait briefly for the expected figure.
    const seen = await waitForMirror(async () => {
      const balance = await mirrorBalance(network, account);
      return balance === expected ? balance : null;
    }, 6).catch(() => mirrorBalance(network, account));
    rows.push({ mind: mind.id, account, ledger: expected, network: seen });
  }
  return { equal: rows.every((row) => row.network === row.ledger), rows };
}

export function balanceLines(check: { equal: boolean; rows: BalanceCheck[] }): string[] {
  const differing = check.rows.filter((row) => row.network !== row.ledger);
  if (check.equal) return [`Balances: all ${check.rows.length} minds' balances on the network equal the ledger.`];
  return [
    `Balances: ${differing.length} of ${check.rows.length} minds differ from the ledger:`,
    ...differing.map((row) => `  ${row.mind} ${row.account}: ledger ${formatHbar(row.ledger)}, network ${row.network === null ? "unknown" : formatHbar(row.network)}`),
  ];
}

/** Takes the network's balance for every mind that differs, and moves the difference to the house's figure. */
export function withNetworkBalances(state: EconomyState, rows: readonly BalanceCheck[]): EconomyState {
  const ledger: Record<string, number> = { ...state.ledger };
  for (const row of rows) {
    if (row.network === null || row.network === row.ledger) continue;
    ledger[row.mind] = row.network;
    ledger[HOUSE] = (ledger[HOUSE] ?? 0) - (row.network - row.ledger);
  }
  return { ...state, ledger };
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

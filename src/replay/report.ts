import { formatHbar } from "../engine/money";
import type { Topic } from "../engine/ports";
import type { Finding } from "./findings";
import type { JobRow } from "./job";
import { describeBids } from "./summary";
import type { Verification } from "./verify";

/** What `npm run replay` prints: the source, the config, a table per job, balances, rules and findings. */

export interface ReportSource {
  /** For example "testnet mirror node". */
  readonly where: string;
  readonly topics: Readonly<Record<Topic, string>>;
}

export function table(headers: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = headers.map((header, index) => Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length)));
  const line = (cells: readonly string[]): string => cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join("  ").trimEnd();
  return [line(headers), line(widths.map((width) => "-".repeat(width))), ...rows.map(line)];
}

const list = (items: readonly string[]): string => (items.length === 0 ? "-" : items.join(" "));

function header(verification: Verification, source: ReportSource): string[] {
  const { replay } = verification;
  const counts = (["jobs", "steps", "lineage"] as const).map((topic) => {
    const count = replay.messages.counts[topic];
    return `${topic} ${source.topics[topic]} (${count.ours} of ${count.total} messages)`;
  });
  const config = replay.configFrom === "founding message"
    ? "Engine config: from the run's founding message."
    : "Engine config: NO FOUNDING MESSAGE for this run. Assumed: the repo's default config (src/engine/config.ts), reporters as the founders that close jobs; the house's float is unknown, so the house is not compared.";
  const founders = replay.founders.map((mind) => `${mind.id} ${mind.role}${mind.terminal ? "*" : ""}`).join(", ");
  return [
    `Replay of run "${replay.run}" from public data (${source.where} and the job files in jobs/).`,
    `Topics: ${counts.join("; ")}.`,
    config,
    `Bid rule: ${describeBids(replay.config.bidScheme)}.`,
    `Founders (* closes jobs): ${founders || "none"}; each funded with ${formatHbar(replay.config.initialWealth)} HBAR.`,
  ];
}

function jobCells(row: JobRow, bad: number, index: number): string[] {
  return [
    String(index + 1),
    row.jobId,
    row.mode === "train" ? `train #${row.number}` : "test",
    String(row.steps),
    (row.scoreBp / 10_000).toFixed(2),
    row.end,
    row.void ? "VOID" : "-",
    row.mode === "train" ? `${row.settlement.length}+${row.rent.length}` : "-",
    list(row.deaths.map((death) => `${death.mind}(${death.cause})`)),
    list(row.births.map((birth) => `${birth.mind}(${birth.reason})`)),
    String(row.minds),
    bad === 0 ? "ok" : `MISMATCH x${bad}`,
  ];
}

function jobLines(verification: Verification): string[] {
  const { replay } = verification;
  const rows = replay.rows.map((row, index) => jobCells(row, replay.findings.mismatches(row.jobId).length, index));
  const lines = table(["#", "job", "mode", "steps", "score", "end", "void", "tx", "deaths", "births", "minds", "check"], rows);
  if (replay.stoppedAt !== null) lines.push(`The replay stopped following the money at ${replay.stoppedAt}; not replayed: ${list(replay.skipped)}.`);
  if (replay.open.length > 0) lines.push(`Opened with no result yet: ${replay.open.join(", ")}.`);
  return ["", "Jobs (tx = settlement + rent transfers derived and compared with the result's transactions):", ...lines];
}

function balanceLines(verification: Verification): string[] {
  if (verification.balances.length === 0) return [];
  const rows = verification.balances.map((row) => [
    row.mind,
    row.account,
    row.alive ? "alive" : "dead",
    row.replay === null ? "deleted" : formatHbar(row.replay),
    row.chain === null ? "no account" : row.deleted === true ? "deleted" : formatHbar(row.chain),
    row.ok ? "ok" : "MISMATCH",
  ]);
  return ["", "Balances now on the mirror node (HBAR), after the last job:", ...table(["mind", "account", "status", "replay", "chain", "check"], rows)];
}

function ruleLines(verification: Verification): string[] {
  if (verification.rules.length === 0) return [];
  const rows = verification.rules.map((rule) => [rule.jobId, rule.commitment, rule.file]);
  return ["", "Hidden rules (commitment before the job, reveal after it) and job files:", ...table(["job", "commitment", "job file"], rows)];
}

const findingLine = (finding: Finding): string => `  ${finding.level === "mismatch" ? "MISMATCH" : "note"} [${finding.job ?? "run"}] ${finding.text}`;

export function renderVerification(verification: Verification, source: ReportSource): string[] {
  const { replay } = verification;
  const mismatches = replay.findings.items.filter((item) => item.level === "mismatch");
  const notes = replay.findings.items.filter((item) => item.level === "note");
  const train = replay.rows.filter((row) => row.mode === "train").length;
  const verdict = mismatches.length === 0 ? "everything matches." : `${mismatches.length} mismatch(es).`;
  return [
    ...header(verification, source),
    ...jobLines(verification),
    ...balanceLines(verification),
    ...ruleLines(verification),
    ...(mismatches.length + notes.length > 0 ? ["", "Findings:", ...mismatches.map(findingLine), ...notes.map(findingLine)] : []),
    "",
    `Result: ${replay.rows.length} jobs replayed (${train} training, ${replay.rows.length - train} test); ${verdict}`,
  ];
}

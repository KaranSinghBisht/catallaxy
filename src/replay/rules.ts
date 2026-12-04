import type { DeskJob } from "../desk/types";
import { canonical, ruleCommitment } from "../run/commit";
import type { Findings } from "./findings";
import type { OpenMsg, RunMessages } from "./messages";

/**
 * (c) The hidden rules: each revealed rule against the commitment posted before its job, and each
 * job's opening message against the job file committed in jobs/.
 */

export interface RuleRow {
  readonly jobId: string;
  readonly commitment: "kept" | "broken" | "not revealed";
  readonly file: "same" | "differs" | "no file";
}

/** A held-out pass plays job `h01` as `h01-<label>-r<n>`; the job file is `h01`'s. */
function fileFor(jobId: string, files: ReadonlyMap<string, DeskJob>): DeskJob | undefined {
  return files.get(jobId) ?? files.get(jobId.replace(/-[a-z0-9]{1,8}-r\d+$/, ""));
}

function sameAsFile(open: OpenMsg, file: DeskJob | undefined, findings: Findings): RuleRow["file"] {
  if (file === undefined) return "no file";
  const differences = [
    open.brief === file.brief ? null : "brief",
    open.f === file.family ? null : "family",
    open.k === file.token ? null : "token",
    open.n === file.network ? null : "network",
    open.at === (file.snapshot?.block ?? null) ? null : "snapshot block",
  ].filter((item) => item !== null);
  if (differences.length === 0) return "same";
  findings.mismatch(open.j, `the opening message differs from the job file in: ${differences.join(", ")}`);
  return "differs";
}

export function checkRules(messages: RunMessages, files: ReadonlyMap<string, DeskJob>, findings: Findings): RuleRow[] {
  const opened = new Map<string, OpenMsg>();
  const rows = new Map<string, RuleRow>();
  for (const message of messages.jobs) {
    if (message.t === "job") {
      opened.set(message.j, message);
      rows.set(message.j, { jobId: message.j, commitment: "not revealed", file: sameAsFile(message, fileFor(message.j, files), findings) });
    } else if (message.t === "result" && !opened.has(message.j)) {
      findings.mismatch(message.j, "no opening message with a rule commitment before the job's result");
    } else if (message.t === "rule") {
      const open = opened.get(message.j);
      if (open === undefined) {
        findings.mismatch(message.j, "a rule is revealed for a job that was never opened");
        continue;
      }
      const kept = ruleCommitment(message.rule, message.salt) === open.c;
      if (!kept) findings.mismatch(message.j, `the revealed rule and salt do not hash to the commitment in jobs #${open.seq}`);
      const file = fileFor(message.j, files);
      const ruleDiffers = file !== undefined && canonical(file.rule) !== canonical(message.rule);
      if (ruleDiffers) findings.mismatch(message.j, "the revealed rule differs from the job file's rule");
      const fileStatus = ruleDiffers ? "differs" : (rows.get(message.j)?.file ?? "no file");
      rows.set(message.j, { jobId: message.j, commitment: kept ? "kept" : "broken", file: fileStatus });
    }
  }
  return [...rows.values()];
}

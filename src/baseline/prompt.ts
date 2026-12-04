import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { JobView } from "../engine/ports";
import { renderEvidence, type PromptBook } from "../model/prompts";

/**
 * What the single agent is shown: what the minds are shown together (the common rules, every
 * role's text and tool, the generation-0 strategy once, the brief, the step and the evidence)
 * and nothing more. Nothing here reads `job.data`, which holds the hidden rule.
 */

export function loadBaselineText(dir = "prompts"): string {
  return readFileSync(join(dir, "baseline.md"), "utf8").trim();
}

export interface SoloPromptParts {
  readonly book: PromptBook;
  readonly baseline: string;
  /** The tools, in the order they are described. */
  readonly roles: readonly string[];
  readonly toolDescription: (role: string) => string;
}

function roleBlock(parts: SoloPromptParts, role: string): string {
  const text = parts.book.roles[role];
  if (text === undefined) throw new Error(`no prompt for role ${role}`);
  return `${text}\n\nTool \`${role}\`: ${parts.toolDescription(role)}`;
}

/** The frozen part of the prompt, the same for every step of every job. */
export function soloSystem(parts: SoloPromptParts): string {
  return [
    parts.book.common,
    parts.baseline,
    ...parts.roles.map((role) => roleBlock(parts, role)),
    `The strategy every member starts with:\n${parts.book.generation0}`,
  ].join("\n\n");
}

/** One step's user turn. */
export function soloTurn(view: JobView): string {
  return [
    `JOB BRIEF\n${view.job.brief}`,
    `STEP ${view.step} of ${view.maxSteps}`,
    `EVIDENCE SO FAR\n${renderEvidence(view.evidence)}`,
  ].join("\n\n");
}

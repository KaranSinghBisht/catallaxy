import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BirthContext, Evidence, JobView } from "../engine/ports";
import type { Mind, MindId } from "../engine/types";

/**
 * Builds what a mind is shown. A mind sees the brief and the evidence, never the rest of the job
 * (`job.data` holds the hidden rule) — nothing in this file reads it.
 */

export interface PromptBook {
  readonly common: string;
  readonly roles: Readonly<Record<string, string>>;
  readonly generation0: string;
  readonly wake: string;
  readonly act: string;
  readonly mutate: string;
  readonly amend: string;
}

export function loadPrompts(roles: readonly string[], dir = "prompts"): PromptBook {
  const read = (name: string): string => readFileSync(join(dir, name), "utf8").trim();
  return {
    common: read("common.md"),
    roles: Object.fromEntries(roles.map((role) => [role, read(join("roles", `${role}.md`))])),
    generation0: read("generation0.md"),
    wake: read("wake.md"),
    act: read("act.md"),
    mutate: read("mutate.md"),
    amend: read("amend.md"),
  };
}

function roleText(book: PromptBook, role: string): string {
  const text = book.roles[role];
  if (text === undefined) throw new Error(`no prompt for role ${role}`);
  return text;
}

/** A mind's whole prompt: the frozen parts, then its strategy, which is the only part births change. */
export function systemPrompt(book: PromptBook, mind: Mind, toolDescription: string): string {
  return [
    book.common,
    `${roleText(book, mind.role)}\n\nYour tool \`${mind.role}\`: ${toolDescription}`,
    `Your strategy:\n${mind.genome}`,
  ].join("\n\n");
}

const compact = (value: unknown): string => JSON.stringify(value ?? null);

/** The evidence as numbered lines. `mark` flags one mind's own turns with ">>>" (for an amendment). */
export function renderEvidence(evidence: readonly Evidence[], mark: MindId | null = null): string {
  if (evidence.length === 0) return "(none yet)";
  return evidence
    .map((item) => {
      const flag = mark !== null && item.mind === mark ? ">>> " : "";
      const status = item.ok ? "" : ", FAILED";
      return `${flag}E${item.n} [${item.role} by ${item.mind}, step ${item.step}${status}] input ${compact(item.input)} → ${item.output}`;
    })
    .join("\n");
}

function state(mind: Mind, view: JobView): string {
  return [
    `You are ${mind.id}.`,
    `JOB BRIEF\n${view.job.brief}`,
    `STEP ${view.step} of ${view.maxSteps}`,
    `EVIDENCE SO FAR\n${renderEvidence(view.evidence)}`,
  ].join("\n\n");
}

export function wakeTurn(book: PromptBook, mind: Mind, view: JobView): string {
  return `${state(mind, view)}\n\n${book.wake}`;
}

export function actTurn(book: PromptBook, mind: Mind, view: JobView): string {
  return `${state(mind, view)}\n\n${book.act.replaceAll("{{role}}", mind.role)}`;
}

function member(mind: Mind, toolDescription: string): string {
  return [`ROLE\n${mind.role}`, `TOOL\n${toolDescription}`, `CURRENT STRATEGY\n${mind.genome}`].join("\n\n");
}

/** A mutation sees the parent's strategy and nothing about any job, as in the paper. */
export function mutateTurn(parent: Mind, toolDescription: string): string {
  return member(parent, toolDescription);
}

/** An amendment sees the job that just ended, its score and the checker's notes. */
export function amendTurn(source: Mind, toolDescription: string, context: BirthContext): string {
  const score = (context.verdict.scoreBp / 10_000).toFixed(2);
  return [
    member(source, toolDescription),
    `JOB BRIEF\n${context.job.brief}`,
    `SCORE\n${score} out of 1. ${context.verdict.notes.join("; ")}`,
    `WHAT HAPPENED (this member is ${source.id})\n${renderEvidence(context.evidence, source.id)}`,
  ].join("\n\n");
}

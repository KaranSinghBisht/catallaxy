import type { z } from "zod";
import type { Evidence, ToolResult } from "../../engine/ports";
import type { FactSource } from "../facts";
import type { DeskLimits } from "../guardrails";
import type { Mover } from "../mover";
import type { Provider } from "../provider";
import type { Trader } from "../trader";
import type { DeskJob } from "../types";

/** What a tool can reach while it runs. A mind reaches none of it except through the tool's input. */
export interface DeskContext {
  readonly job: DeskJob;
  readonly facts: FactSource;
  readonly trader: Trader;
  readonly mover: Mover;
  readonly provider: Provider;
  readonly limits: DeskLimits;
  readonly evidence: readonly Evidence[];
}

/** A role's one tool. `description` and `input` are what the model is shown. */
export interface DeskTool {
  readonly role: string;
  readonly description: string;
  readonly input: z.ZodType;
  run(input: unknown, context: DeskContext): Promise<ToolResult>;
}

/** Every tool answers with compact JSON, so later minds and the checker can read it. */
export const answer = (payload: unknown, final = false): ToolResult => ({ output: JSON.stringify(payload), ok: true, final });

/** A rejected input or a refused action: the step is spent and the reason goes on the record. */
export const refuse = (reason: string): ToolResult => ({ output: JSON.stringify({ error: reason }), ok: false, final: false });

function describeIssues(error: z.ZodError): string {
  const text = error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ");
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/** Wraps a tool so its input is validated before it runs. */
export function defineTool<S extends z.ZodType>(spec: {
  readonly role: string;
  readonly description: string;
  readonly input: S;
  run(input: z.infer<S>, context: DeskContext): Promise<ToolResult>;
}): DeskTool {
  return {
    role: spec.role,
    description: spec.description,
    input: spec.input,
    async run(raw, context) {
      const parsed = spec.input.safeParse(raw);
      if (!parsed.success) return refuse(`bad input: ${describeIssues(parsed.error)}`);
      return spec.run(parsed.data, context);
    },
  };
}

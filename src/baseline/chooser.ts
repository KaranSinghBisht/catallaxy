import type { JobView } from "../engine/ports";
import { nextStep } from "../model/scripted";
import type { AnthropicModel } from "../model/anthropic";
import { soloTurn } from "./prompt";

/** What picks the single agent's tool and input at a step. */

export interface Choice {
  readonly role: string;
  readonly input: unknown;
}

export interface Chooser {
  /** `roles` are the tools offered at this step. Throws when no usable choice comes back. */
  choose(view: JobView, roles: readonly string[]): Promise<Choice>;
}

/** The real model: one forced tool call per step, with the frozen prompt built once. */
export class ClaudeChooser implements Chooser {
  constructor(
    private readonly model: Pick<AnthropicModel, "choose">,
    private readonly system: string,
  ) {}

  choose(view: JobView, roles: readonly string[]): Promise<Choice> {
    return this.model.choose({ system: this.system, turn: soloTurn(view), roles, job: view.job.id, step: view.step });
  }
}

/** The scripted expert as the one agent. It reads the hidden rule, so it only tests the pipeline. */
export class ScriptedChooser implements Chooser {
  async choose(view: JobView, roles: readonly string[]): Promise<Choice> {
    const step = nextStep(view);
    if (step === null) throw new Error(`the scripted agent has nothing to do at step ${view.step}`);
    if (!roles.includes(step.role)) throw new Error(`the scripted agent wants ${step.role}, which is not offered at step ${view.step}`);
    return step;
  }
}

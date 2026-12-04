import type { JobView, ToolResult, ToolsPort } from "../../engine/ports";
import type { Mind } from "../../engine/types";
import type { DeskLimits } from "../guardrails";
import { deskJobOf, type JobWorlds } from "../worlds";
import { depth } from "./depth";
import { holders } from "./holders";
import { powers } from "./powers";
import { reporter } from "./reporter";
import { swap } from "./swap";
import type { DeskTool } from "./tool";

/** Layer 1: three analysts, one trader and the role that closes the job. */
export const LAYER_1: readonly DeskTool[] = [powers, depth, holders, swap, reporter];

/** The engine's tools port for the desk: a mind's role names its one tool. */
export class DeskTools implements ToolsPort {
  private readonly byRole: ReadonlyMap<string, DeskTool>;

  constructor(
    private readonly worlds: JobWorlds,
    private readonly limits: DeskLimits,
    tools: readonly DeskTool[] = LAYER_1,
  ) {
    this.byRole = new Map(tools.map((tool) => [tool.role, tool]));
  }

  toolFor(role: string): DeskTool {
    const tool = this.byRole.get(role);
    if (tool === undefined) throw new Error(`no tool for role ${role}`);
    return tool;
  }

  async run(mind: Mind, input: unknown, view: JobView): Promise<ToolResult> {
    const job = deskJobOf(view.job);
    const world = this.worlds.forJob(job);
    return this.toolFor(mind.role).run(input, { job, ...world, limits: this.limits, evidence: view.evidence });
  }
}

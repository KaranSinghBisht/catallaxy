import type { JobView, ToolResult, ToolsPort } from "../../engine/ports";
import type { Mind } from "../../engine/types";
import type { DeskLimits } from "../guardrails";
import { deskJobOf, type JobWorlds } from "../worlds";
import { calc } from "./calc";
import { depth } from "./depth";
import { feed } from "./feed";
import { history } from "./history";
import { yields } from "./yields";
import { holders } from "./holders";
import { liquidity } from "./liquidity";
import { powers } from "./powers";
import { reporter } from "./reporter";
import { schedule } from "./schedule";
import { swap } from "./swap";
import type { DeskTool } from "./tool";

/**
 * The desk's tools, one per role. Layer 1: three analysts (powers, depth, holders), one trader (swap)
 * and the role that closes the job (reporter). Layer 2 adds the calculator (calc), price history (history),
 * yields (yields) and Chainlink's price feeds (feed); layer 3 the guarded move (schedule) and liquidity (liquidity).
 */
export const DESK_TOOLS: readonly DeskTool[] = [powers, depth, holders, feed, swap, liquidity, schedule, calc, history, yields, reporter];

/** The engine's tools port for the desk: a mind's role names its one tool. */
export class DeskTools implements ToolsPort {
  private readonly byRole: ReadonlyMap<string, DeskTool>;

  constructor(
    private readonly worlds: JobWorlds,
    private readonly limits: DeskLimits,
    tools: readonly DeskTool[] = DESK_TOOLS,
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

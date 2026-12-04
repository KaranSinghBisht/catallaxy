import type { DeskJob } from "../desk/types";
import { toEngineJob } from "../desk/worlds";
import type { EngineConfig } from "../engine/config";
import { FAILED_ACTION_OUTPUT } from "../engine/job";
import { StopRun, type CheckerPort, type EngineLog, type Evidence, type JobView, type ToolsPort, type Verdict } from "../engine/ports";
import type { Mind } from "../engine/types";
import type { Chooser } from "./chooser";

/**
 * One job for the single agent, by the engine's rules (src/engine/job.ts) with no auction and
 * no payments: up to `maxSteps` steps of one tool call each. The job ends when the reporter's
 * tool is called. A step whose answer cannot be used is wasted and shows in the evidence as a
 * failure, as a failed action does for a mind.
 */

export const SOLO = "solo";
const TERMINAL_ROLE = "reporter";

export interface SoloStep {
  readonly step: number;
  /** The tool called, or null when the model gave no usable call. */
  readonly role: string | null;
  readonly input: unknown;
  readonly ok: boolean;
  readonly final: boolean;
}

export interface SoloRecord {
  readonly jobId: string;
  readonly end: "final_answer" | "step_limit";
  readonly steps: readonly SoloStep[];
  readonly evidence: readonly Evidence[];
  readonly verdict: Verdict;
}

export interface SoloPorts {
  readonly chooser: Chooser;
  readonly tools: ToolsPort;
  readonly checker: CheckerPort;
  readonly log: EngineLog;
  /** The tools the agent holds, in the order they are described. */
  readonly roles: readonly string[];
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
}

function soloMind(role: string): Mind {
  return { id: SOLO, serial: 0, role, genome: "", bid: null, generation: 0, parent: null, method: "seed", terminal: role === TERMINAL_ROLE };
}

/** The last `terminalSteps` steps allow only the reporter, as they allow only terminal minds in the engine. */
function offered(step: number, config: EngineConfig, roles: readonly string[]): readonly string[] {
  return step > config.maxSteps - config.terminalSteps ? [TERMINAL_ROLE] : roles;
}

function wasted(step: number, role: string | null, input: unknown, n: number): Evidence {
  return { n, step, mind: SOLO, role: role ?? "none", input, output: FAILED_ACTION_OUTPUT, ok: false, final: false };
}

/** One step. A failure other than StopRun wastes the step. */
async function takeStep(view: JobView, roles: readonly string[], ports: SoloPorts): Promise<Evidence> {
  const n = view.evidence.length + 1;
  let role: string | null = null;
  let input: unknown = null;
  try {
    const choice = await ports.chooser.choose(view, roles);
    role = choice.role;
    input = choice.input;
    const result = await ports.tools.run(soloMind(role), input, view);
    return { n, step: view.step, mind: SOLO, role, input, ...result };
  } catch (error) {
    if (error instanceof StopRun) throw error;
    ports.log.warn("step wasted", { step: view.step, role, error: describe(error) });
    return wasted(view.step, role, input, n);
  }
}

export async function playSolo(job: DeskJob, ports: SoloPorts, config: EngineConfig): Promise<SoloRecord> {
  const engineJob = toEngineJob(job);
  const evidence: Evidence[] = [];
  const steps: SoloStep[] = [];
  let end: SoloRecord["end"] = "step_limit";
  for (let step = 1; step <= config.maxSteps; step += 1) {
    const view: JobView = { job: engineJob, step, maxSteps: config.maxSteps, evidence: [...evidence] };
    const item = await takeStep(view, offered(step, config, ports.roles), ports);
    evidence.push(item);
    steps.push({ step, role: item.role === "none" ? null : item.role, input: item.input, ok: item.ok, final: item.final });
    if (item.final) {
      end = "final_answer";
      break;
    }
  }
  const verdict = await ports.checker.score(engineJob, evidence);
  return { jobId: job.id, end, steps, evidence, verdict };
}

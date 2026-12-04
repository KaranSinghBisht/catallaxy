import { describe, expect, it } from "vitest";
import { DeskChecker } from "../desk/checker/index";
import { executionJob, fakeWorlds, SAUCE, TEST_LIMITS, vetJob } from "../desk/testing";
import { DeskTools, DESK_TOOLS } from "../desk/tools/index";
import type { DeskJob } from "../desk/types";
import { engineConfig } from "../engine/config";
import { StopRun } from "../engine/ports";
import { AnthropicModel, type MessagesClient, type ModelReply, type ModelRequest } from "../model/anthropic";
import { loadPrompts } from "../model/prompts";
import { HAIKU_5_5, SpendMeter, usd } from "../model/spend";
import { silentLogger } from "../run/log";
import { ClaudeChooser, ScriptedChooser, type Chooser } from "./chooser";
import { requireRecorded } from "./guard";
import { runPasses, summarise } from "./passes";
import { playSolo, type SoloPorts } from "./play";
import { loadBaselineText, soloSystem } from "./prompt";

const ROLES = DESK_TOOLS.map((tool) => tool.role);
const config = engineConfig();

function ports(chooser: Chooser): SoloPorts {
  const { worlds } = fakeWorlds();
  const tools = new DeskTools(worlds, TEST_LIMITS);
  return { chooser, tools, checker: new DeskChecker(worlds, TEST_LIMITS), log: silentLogger, roles: ROLES };
}

const nameOf = (tool: unknown): string => (tool as { name: string }).name;
const toolUse = (name: string, input: unknown) => ({ type: "tool_use", id: "toolu_1", name, input });
const reply = (blocks: unknown[], stop: ModelReply["stop_reason"] = "tool_use"): ModelReply =>
  ({ content: blocks, stop_reason: stop, usage: { input_tokens: 1_000, output_tokens: 20 } }) as unknown as ModelReply;

/** A Claude chooser over a canned client; `requests` records every body sent. */
function claude(answers: (ModelReply | Error)[], meter = new SpendMeter(HAIKU_5_5, usd(5), usd(10))) {
  const requests: ModelRequest[] = [];
  const client: MessagesClient = {
    async create(body) {
      requests.push(body);
      const next = answers.shift();
      if (next === undefined) throw new Error("no canned answer left");
      if (next instanceof Error) throw next;
      return next;
    },
  };
  const prompts = loadPrompts(ROLES);
  const tools = new DeskTools(fakeWorlds().worlds, TEST_LIMITS);
  const model = new AnthropicModel({ client, meter, prompts, toolFor: (role) => tools.toolFor(role), log: silentLogger });
  const system = soloSystem({ book: prompts, baseline: loadBaselineText(), roles: ROLES, toolDescription: (role) => tools.toolFor(role).description });
  return { chooser: new ClaudeChooser(model, system), requests };
}

const memo = { decision: "approve", findings: [], venue: null, tokens_out: null, answer_units: null, allocation: null, text: "done" };
const depthCall = (venue: string) => toolUse("depth", { token: SAUCE, hbar: 2, venue });
const swapCall = toolUse("swap", { token: SAUCE, hbar: 2, venue: "v1", min_tokens_out: "112300000" });

describe("a full job", () => {
  it("runs the scripted expert to a full score with no auction", async () => {
    const record = await playSolo(vetJob(), ports(new ScriptedChooser()), config);
    expect(record.end).toBe("final_answer");
    expect(record.verdict.scoreBp).toBe(10_000);
    expect(record.evidence.map((item) => item.role)).toEqual(["powers", "depth", "depth", "swap", "reporter"]);
    expect(record.evidence.every((item) => item.mind === "solo" && item.ok)).toBe(true);
  });

  it("scores a job the model plays through the fake client, one forced call per step", async () => {
    const { chooser, requests } = claude([
      reply([toolUse("powers", { token: SAUCE })]),
      reply([depthCall("v1")]),
      reply([depthCall("v2")]),
      reply([swapCall]),
      reply([toolUse("reporter", memo)]),
    ]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.end).toBe("final_answer");
    expect(record.steps).toHaveLength(5);
    expect(record.verdict.scoreBp).toBeGreaterThan(0);
    expect(requests).toHaveLength(5);
    expect(requests[0]).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 800,
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
      tool_choice: { type: "any", disable_parallel_tool_use: true },
    });
    expect(requests[0]?.tools?.map(nameOf)).toEqual(ROLES);
    expect(requests[0]?.tools?.every((tool) => "strict" in tool && tool.strict === true)).toBe(true);
    expect(JSON.stringify(requests[0]?.messages)).toContain("STEP 1 of 8");
    expect(JSON.stringify(requests[4]?.messages)).toContain("E4 [swap by solo, step 4]");
  });

  it("offers only the reporter on the last step", async () => {
    const answers = Array.from({ length: 7 }, () => reply([depthCall("v1")]));
    const { chooser, requests } = claude([...answers, reply([toolUse("reporter", memo)])]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.end).toBe("final_answer");
    expect(requests[6]?.tools).toHaveLength(DESK_TOOLS.length);
    expect(requests[7]?.tools?.map(nameOf)).toEqual(["reporter"]);
  });
});

describe("a reply with several tool calls", () => {
  it("plays the first, as a mind's reply is read, and the job goes on", async () => {
    const { chooser } = claude([reply([toolUse("powers", { token: SAUCE }), depthCall("v1"), depthCall("v2")]), reply([toolUse("reporter", memo)])]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.evidence.map((item) => [item.role, item.ok])).toEqual([
      ["powers", true],
      ["reporter", true],
    ]);
    expect(record.end).toBe("final_answer");
  });
});

describe("a reply cut off by the output cap", () => {
  it("plays its first call when a whole call came before the cut", async () => {
    const { chooser } = claude([reply([toolUse("powers", { token: SAUCE }), toolUse("powers", {})], "max_tokens"), reply([toolUse("reporter", memo)])]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.evidence.map((item) => [item.role, item.ok])).toEqual([
      ["powers", true],
      ["reporter", true],
    ]);
  });

  it("wastes the step when its only call was cut off", async () => {
    const { chooser } = claude([reply([toolUse("powers", {})], "max_tokens"), reply([toolUse("reporter", memo)])]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.evidence[0]).toMatchObject({ role: "none", ok: false });
    expect(record.end).toBe("final_answer");
  });
});

describe("the baseline's prompt", () => {
  it("names every tool it is offered and no fixed count", () => {
    const system = soloSystem({ book: loadPrompts(ROLES), baseline: loadBaselineText(), roles: ROLES, toolDescription: () => "a tool" });
    for (const role of ROLES) expect(system).toContain(`Tool \`${role}\``);
    expect(loadBaselineText()).not.toMatch(/\b(five|six|seven|eight|nine) tools\b/);
  });
});

describe("the step limit", () => {
  it("ends the job after the engine's maxSteps without a memo, and the checker scores that", async () => {
    const small = engineConfig({ maxSteps: 3, terminalSteps: 1 });
    const never: Chooser = { choose: async (_view, roles) => ({ role: roles[0] ?? "powers", input: { token: SAUCE } }) };
    const record = await playSolo(vetJob(), ports(never), small);
    expect(record.end).toBe("step_limit");
    expect(record.steps).toHaveLength(3);
    expect(record.verdict.scoreBp).toBe(0);
  });
});

describe("a wasted step", () => {
  it("is a failed item in the evidence and the job goes on", async () => {
    const { chooser } = claude([
      reply([{ type: "text", text: "hm" }], "end_turn"),
      reply([toolUse("reporter", memo)]),
    ]);
    const record = await playSolo(executionJob(), ports(chooser), config);
    expect(record.steps[0]).toMatchObject({ step: 1, role: null, ok: false, final: false });
    expect(record.evidence[0]).toMatchObject({ n: 1, mind: "solo", role: "none", output: "error: the action failed", ok: false, final: false });
    expect(record.end).toBe("final_answer");
    expect(record.evidence).toHaveLength(2);
  });

  it("covers a tool's refusal of its input, which costs the step but not the job", async () => {
    const { chooser } = claude([reply([toolUse("depth", { token: SAUCE, hbar: 2, venue: "v9" })]), reply([toolUse("reporter", memo)])]);
    const record = await playSolo(vetJob(), ports(chooser), config);
    expect(record.evidence[0]).toMatchObject({ role: "depth", ok: false });
    expect(record.end).toBe("final_answer");
  });
});

describe("a stop", () => {
  it("is raised when the model gives no answer, and ends the command with complete passes kept", async () => {
    const outage = new Error("down");
    const { chooser } = claude([reply([toolUse("reporter", memo)]), outage]);
    const jobs: DeskJob[] = [{ ...executionJob(), id: "a" }, { ...executionJob(), id: "b" }];
    const { worlds } = fakeWorlds();
    const solo: SoloPorts = { ...ports(chooser), checker: new DeskChecker(worlds, TEST_LIMITS) };
    const stops: string[] = [];
    const done: string[] = [];
    const passes = await runPasses(jobs, 2, solo, config, { onJob: (_n, job) => done.push(job.id), onStop: (job, reason) => stops.push(`${job.id}: ${reason}`) });
    expect(done).toEqual(["a"]);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toContain("the model API is unavailable");
    const summary = summarise(passes, jobs.length, { run: "t", model: "m", spend: null });
    expect(summary).toMatchObject({ agent: "single", model: "m", label: "baseline", completePasses: 0, meanOfPasses: 0, lowestPass: null, highestPass: null });
    expect(summary.passes[0]?.scores).toHaveLength(1);
  });

  it("stops at the spend cap before calling the model", async () => {
    const { chooser, requests } = claude([reply([depthCall("v1")])], new SpendMeter(HAIKU_5_5, 1, usd(10)));
    await expect(chooser.choose({ job: { id: "x", brief: "b" }, step: 1, maxSteps: 8, evidence: [] }, ROLES)).resolves.toBeDefined();
    await expect(chooser.choose({ job: { id: "x", brief: "b" }, step: 2, maxSteps: 8, evidence: [] }, ROLES)).rejects.toThrow(StopRun);
    expect(requests).toHaveLength(1);
  });

  it("summarises complete passes with the held-out fields", () => {
    const score = (scoreBp: number) => ({ id: "a", family: "A", scoreBp, end: "final_answer" });
    const summary = summarise([{ repeat: 1, scores: [score(10_000)] }, { repeat: 2, scores: [score(5_000)] }], 1, { run: "t", model: "m", spend: null });
    expect(summary).toMatchObject({ completePasses: 2, meanOfPasses: 0.75, lowestPass: 0.5, highestPass: 1, afterTrainingJobs: 0, jobs: 1 });
  });
});

describe("a live job", () => {
  it("is refused with a clear message", () => {
    expect(() => requireRecorded([vetJob()])).toThrow("recorded jobs only; these have no snapshot: job-a");
    expect(() => requireRecorded([vetJob({}, { snapshot: { block: 1, timestamp: "1.1" } })])).not.toThrow();
  });
});

describe("what the model is shown", () => {
  /** Numbers that appear in the hidden rule but nowhere in the brief. */
  const job = vetJob({ forbidKeys: ["wipe"], maxFeeBp: 8641, minPoolHbar: 60_613, maxHolderPct: 41.27 });

  it("holds no value from the hidden rule and no key of job.data but the brief", async () => {
    const { chooser, requests } = claude([
      reply([toolUse("powers", { token: SAUCE })]),
      reply([depthCall("v1")]),
      reply([toolUse("reporter", memo)]),
    ]);
    await playSolo(job, ports(chooser), config);
    expect(requests).toHaveLength(3);
    const sent = JSON.stringify(requests);
    for (const secret of ["8641", "60613", "60_613", "41.27", "forbidKeys", "maxFeeBp", "minPoolHbar", "maxHolderPct", '"rule"', "snapshot", "family", "tradeHbar"]) {
      expect(sent, `the request holds "${secret}"`).not.toContain(secret);
    }
    expect(sent).toContain(job.brief);
  });

  it("is what the minds are shown together: the common rules, every role and tool, the strategy once", async () => {
    const { chooser, requests } = claude([reply([toolUse("reporter", memo)])]);
    await playSolo(job, ports(chooser), config);
    const system = String(requests[0]?.system);
    const prompts = loadPrompts(ROLES);
    const tools = new DeskTools(fakeWorlds().worlds, TEST_LIMITS);
    expect(system).toContain(prompts.common);
    expect(system).toContain(loadBaselineText());
    for (const role of ROLES) {
      expect(system).toContain(prompts.roles[role]);
      expect(system).toContain(tools.toolFor(role).description);
    }
    expect(system.split(prompts.generation0)).toHaveLength(2);
  });
});

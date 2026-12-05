import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { evidenceItem, roleMind, SAUCE, vetJob, viewOf } from "../desk/testing";
import { DESK_TOOLS } from "../desk/tools/index";
import { StopRun, type BirthContext } from "../engine/ports";
import { silentLogger } from "../run/log";
import { AnthropicModel, ModelError, type CallTrace, type MessagesClient, type ModelReply, type ModelRequest, type ModelSettings } from "./anthropic";
import { loadPrompts } from "./prompts";
import { HAIKU_5_5, SpendMeter, usd } from "./spend";

const prompts = loadPrompts(DESK_TOOLS.map((tool) => tool.role));
const STRATEGY = "Check before you leap.";
const THOUGHT = "The keys are in; the job needs a V1 quote, which my tool gives.";
const mind = (role: string) => ({ ...roleMind(role), genome: STRATEGY });

const toolUse = (name: string, input: unknown) => ({ type: "tool_use", id: "toolu_1", name, input });
function reply(blocks: unknown[], stop: ModelReply["stop_reason"] = "tool_use", usage = { input_tokens: 1_000, output_tokens: 20 }): ModelReply {
  return { content: blocks, stop_reason: stop, usage } as unknown as ModelReply;
}

function setup(answers: (ModelReply | Error)[], settings: Partial<ModelSettings> = {}, meter = new SpendMeter(HAIKU_5_5, usd(5), usd(10))) {
  const requests: ModelRequest[] = [];
  const traces: CallTrace[] = [];
  const client: MessagesClient = {
    async create(body) {
      requests.push(body);
      const next = answers.shift();
      if (next === undefined) throw new Error("no canned answer left");
      if (next instanceof Error) throw next;
      return next;
    },
  };
  const toolFor = (role: string) => {
    const tool = DESK_TOOLS.find((candidate) => candidate.role === role);
    if (tool === undefined) throw new Error(`no tool ${role}`);
    return tool;
  };
  const model = new AnthropicModel({ client, meter, prompts, toolFor, log: silentLogger, settings, trace: (entry) => traces.push(entry) });
  return { model, requests, traces, meter };
}

/** A job whose hidden rule holds numbers that appear nowhere in its brief. */
const job = vetJob({ forbidKeys: ["wipe"], maxFeeBp: 137, minPoolHbar: 4_321, maxHolderPct: 37 });
const evidence = [evidenceItem(1, "powers", { token: SAUCE, wipe_key: null })];
const view = viewOf(job, evidence, 2);

describe("a wake-up", () => {
  it("asks for a thought and then a yes or no, with the mind's full prompt, and returns the answer", async () => {
    const { model, requests, traces } = setup([reply([toolUse("decide", { thought: THOUGHT, act: true })])]);
    expect(await model.wake(mind("depth"), view)).toBe(true);

    const [request] = requests;
    expect(request).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 256,
      thinking: { type: "disabled" },
      tool_choice: { type: "tool", name: "decide" },
      tools: [{ name: "decide", strict: true, input_schema: { additionalProperties: false, required: ["thought", "act"] } }],
    });
    // A strict call writes its fields in schema order: the thought comes before the decision.
    const schema = (request?.tools?.[0] as Anthropic.Tool | undefined)?.input_schema;
    expect(Object.keys((schema?.properties ?? {}) as object)).toEqual(["thought", "act"]);
    expect(JSON.stringify(schema)).toContain("at most about 20 words");
    expect(request?.system).toContain("The desk has no manager");
    expect(request?.system).toContain("Your role is `depth`");
    expect(request?.system).toContain(`Your strategy:\n${STRATEGY}`);
    const turn = JSON.stringify(request?.messages);
    expect(turn).toContain(job.brief);
    expect(turn).toContain("STEP 2 of 8");
    expect(turn).toContain("E1 [powers by m01, step 1]");
    expect(turn).toContain("Should you take action now");
    expect(turn).toContain("first `thought`");
    expect(traces).toEqual([{ kind: "wake", mind: "m02", job: "job-a", step: 2, thought: THOUGHT, answer: true, inputTokens: 1_000, outputTokens: 20 }]);
  });

  it("keeps the thought as one line of at most 200 characters", async () => {
    const long = "The job needs a V1 quote before anyone files. ".repeat(6);
    const { model, traces } = setup([
      reply([toolUse("decide", { thought: "  The job needs\n a V1 quote;\tmine gives it.  ", act: true })]),
      reply([toolUse("decide", { thought: long, act: false })]),
    ]);
    await model.wake(mind("depth"), view);
    await model.wake(mind("depth"), view);
    expect(traces[0]?.thought).toBe("The job needs a V1 quote; mine gives it.");
    expect(traces[1]?.thought).toHaveLength(200);
    expect(traces[1]?.thought?.endsWith("…")).toBe(true);
    expect(long.startsWith(traces[1]?.thought?.slice(0, -1) ?? "x")).toBe(true);
  });

  it("takes the decision when the thought is missing, blank or not text, and records no thought", async () => {
    const { model, traces } = setup([
      reply([toolUse("decide", { act: true })]),
      reply([toolUse("decide", { thought: " \n ", act: false })]),
      reply([toolUse("decide", { thought: 7, act: true })]),
    ]);
    expect(await model.wake(mind("depth"), view)).toBe(true);
    expect(await model.wake(mind("depth"), view)).toBe(false);
    expect(await model.wake(mind("depth"), view)).toBe(true);
    expect(traces.map((trace) => "thought" in trace)).toEqual([false, false, false]);
    expect(traces.map((trace) => trace.answer)).toEqual([true, false, true]);
  });

  it("fails as a model error when the decision is missing, or the reply is cut off inside the thought", async () => {
    const { model, traces } = setup([
      reply([toolUse("decide", { thought: THOUGHT })]),
      reply([toolUse("decide", { thought: "The job needs a V1 quote and" })], "max_tokens"),
    ]);
    await expect(model.wake(mind("depth"), view)).rejects.toThrow("did not parse");
    await expect(model.wake(mind("depth"), view)).rejects.toThrow("cut off");
    expect(traces).toEqual([]);
  });

  it("never shows a mind the hidden rule", async () => {
    const { model, requests } = setup([reply([toolUse("decide", { act: false })]), reply([toolUse("powers", { token: SAUCE })])]);
    await model.wake(mind("powers"), view);
    await model.act(mind("powers"), view);
    const sent = JSON.stringify(requests);
    for (const secret of ["137", "4321", "4_321", "maxHolderPct", "forbidKeys", "minPoolHbar", '"rule"']) {
      expect(sent).not.toContain(secret);
    }
  });

  it("fails as a model error when the answer is missing, cut off or declined", async () => {
    const { model } = setup([reply([{ type: "text", text: "yes" }], "end_turn"), reply([{ type: "text", text: "Let me think" }], "max_tokens"), reply([], "refusal")]);
    await expect(model.wake(mind("depth"), view)).rejects.toThrow(ModelError);
    // The error says what came back, so a log can show why the reply ran long.
    await expect(model.wake(mind("depth"), view)).rejects.toThrow('the answer was cut off (text "Let me think")');
    await expect(model.wake(mind("depth"), view)).rejects.toThrow("declined");
  });
});

describe("an action", () => {
  it("forces one call of the mind's own tool with a strict schema and returns its input", async () => {
    const input = { token: SAUCE, hbar: 2, venue: "v1" };
    const { model, requests } = setup([reply([toolUse("depth", input)])]);
    expect(await model.act(mind("depth"), view)).toEqual(input);

    const [request] = requests;
    // Room for a memo's text, written before its decision.
    expect(request).toMatchObject({ max_tokens: 1_600, thinking: { type: "disabled" }, tool_choice: { type: "tool", name: "depth" } });
    expect(request?.tools).toHaveLength(1);
    expect(request?.tools?.[0]).toMatchObject({ name: "depth", strict: true, input_schema: { type: "object", additionalProperties: false, required: ["token", "hbar", "venue"] } });
    expect(JSON.stringify(request?.tools)).not.toContain("pattern");
    expect(JSON.stringify(request?.messages)).toContain("Call your tool `depth` once");
  });

  it("lets the mind think first when that is switched on", async () => {
    const { model, requests } = setup([reply([{ type: "thinking", thinking: "", signature: "s" }, toolUse("depth", {})])], { think: true });
    await model.act(mind("depth"), view);
    expect(requests[0]).toMatchObject({ thinking: { type: "adaptive" }, tool_choice: { type: "auto" } });
  });

  it("fails when the model calls nothing", async () => {
    const { model } = setup([reply([{ type: "text", text: "I would rather not." }], "end_turn")], { think: true });
    await expect(model.act(mind("depth"), view)).rejects.toThrow("did not call depth");
  });
});

describe("births", () => {
  const context: BirthContext = {
    job: view.job,
    evidence: [...evidence, evidenceItem(2, "reporter", { decision: "approve" }, true, true)],
    verdict: { scoreBp: 0, notes: ["wrong decision: the right one was reject"] },
  };

  it("mutates from the parent's strategy alone", async () => {
    const { model, requests, traces } = setup([reply([toolUse("write_strategy", { strategy: "  Check before you leap. Read units twice.  " })])]);
    expect(await model.mutate(mind("depth"), context)).toBe("Check before you leap. Read units twice.");
    const [request] = requests;
    expect(request?.system).toContain("ONE new general-purpose skill");
    const turn = JSON.stringify(request?.messages);
    expect(turn).toContain(STRATEGY);
    expect(turn).not.toContain(job.brief);
    // The cap counts the writer's thinking, so it leaves room for the strategy after it.
    expect(request).toMatchObject({ max_tokens: 8_000, thinking: { type: "adaptive" }, tool_choice: { type: "auto" }, output_config: { effort: "medium" } });
    expect(traces[0]).toMatchObject({ kind: "mutate", mind: "m02", job: null });
  });

  it("amends from the failed job, with the mind's own turns marked", async () => {
    const { model, requests } = setup([reply([toolUse("write_strategy", { strategy: "Do not approve before every condition is checked." })])]);
    await model.amend(mind("reporter"), context);
    const turn = (requests[0]?.messages[0]?.content ?? "") as string;
    expect(turn).toContain(job.brief);
    expect(turn).toContain("0.00 out of 1. wrong decision: the right one was reject");
    expect(turn).toContain(">>> E2 [reporter by m05, step 2]");
    expect(turn).toContain("\nE1 [powers by m01, step 1]");
    expect(turn).not.toContain("4321");
  });

  it("rejects an empty or overlong strategy", async () => {
    const { model } = setup([reply([toolUse("write_strategy", { strategy: "   " })]), reply([toolUse("write_strategy", { strategy: "x".repeat(1_501) })])]);
    await expect(model.mutate(mind("depth"), context)).rejects.toThrow("empty");
    await expect(model.mutate(mind("depth"), context)).rejects.toThrow("too long");
  });
});

describe("spend and failures", () => {
  it("meters every call by kind", async () => {
    const { model, meter } = setup([reply([toolUse("decide", { act: true })]), reply([toolUse("depth", {})])]);
    await model.wake(mind("depth"), view);
    await model.act(mind("depth"), view);
    expect(meter.totals).toMatchObject({ calls: 2, inputTokens: 2_000, outputTokens: 40, nano: 2 * (1_000 * 100 + 20 * 500) });
    expect(Object.keys(meter.byKind())).toEqual(["wake", "act"]);
  });

  it("stops the run at the cap without calling the model again", async () => {
    const meter = new SpendMeter(HAIKU_5_5, 110_000, usd(10));
    const { model, requests } = setup([reply([toolUse("decide", { act: true })])], {}, meter);
    await model.wake(mind("depth"), view);
    await expect(model.wake(mind("depth"), view)).rejects.toThrow(StopRun);
    expect(requests).toHaveLength(1);
  });

  it("stops the run when the API rejects the request or gives no answer, so no mind pays for an outage", async () => {
    const headers = new Headers();
    const denied = Anthropic.APIError.generate(401, { error: { type: "authentication_error", message: "invalid x-api-key" } }, "invalid x-api-key", headers);
    const malformed = Anthropic.APIError.generate(400, { error: { type: "invalid_request_error", message: "bad schema" } }, "bad schema", headers);
    const busy = Anthropic.APIError.generate(529, { error: { type: "overloaded_error", message: "overloaded" } }, "overloaded", headers);
    const { model } = setup([denied, malformed, busy, busy]);
    await expect(model.wake(mind("depth"), view)).rejects.toThrow("refused the request");
    await expect(model.wake(mind("depth"), view)).rejects.toThrow(StopRun);
    await expect(model.wake(mind("depth"), view)).rejects.toThrow("the model API is unavailable: API error 529");
    await expect(model.wake(mind("depth"), view)).rejects.toThrow(StopRun);
  });
});

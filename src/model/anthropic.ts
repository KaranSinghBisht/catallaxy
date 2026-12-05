import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { StopRun, type BirthContext, type EngineLog, type JobView, type ModelPort } from "../engine/ports";
import type { Mind } from "../engine/types";
import { limiter } from "./limit";
import { actTurn, amendTurn, mutateTurn, systemPrompt, wakeTurn, type PromptBook } from "./prompts";
import { strictSchema } from "./schema";
import type { SpendMeter } from "./spend";
import { decideReplySchema, decideSchema, oneLineThought } from "./thought";

/**
 * The minds' model: Claude through the Anthropic SDK. Each call asks for exactly one tool call
 * with a strict schema, so an answer is always machine-readable or a failure.
 */

export interface ModelSettings {
  readonly model: string;
  readonly effort: "low" | "medium" | "high";
  /** Let a mind think before it calls its tool. Off by default: minds are meant to be weak. */
  readonly think: boolean;
  /** Let the writer of a new strategy think first. */
  readonly birthThink: boolean;
  readonly wakeMaxTokens: number;
  readonly actMaxTokens: number;
  readonly birthMaxTokens: number;
  /** The most characters a strategy may have (about 120 words is 800). */
  readonly maxStrategyChars: number;
  /** Calls in flight at once. */
  readonly concurrency: number;
}

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  model: "claude-haiku-5-5",
  effort: "low",
  think: false,
  birthThink: true,
  // A wake-up's tool call alone took 32 tokens (75 at most, in 51,000 calls of runs 1 to 3). Its thought of
  // about 20 words adds some 35, and a thought several times too long (about 140 words) still fits.
  wakeMaxTokens: 256,
  // A memo writes its text (up to 1,500 characters, many of them digits) before its other fields: at 800,
  // 2 of 21 memos in a test on run-2's decisions were cut off. The cap only bounds what is paid for.
  actMaxTokens: 1_600,
  // The writer thinks before it writes, and the cap counts the thinking: at 2,000, 42 of run-2's 71
  // mutation prompts were cut off before the new strategy (the median reply of the others was 1,608 tokens).
  birthMaxTokens: 8_000,
  maxStrategyChars: 1_500,
  concurrency: 8,
};

export type ModelRequest = Anthropic.MessageCreateParamsNonStreaming;
export type ModelReply = Pick<Anthropic.Message, "content" | "stop_reason" | "usage">;

/** The one SDK call this adapter makes, so tests can stand in for it. */
export interface MessagesClient {
  create(body: ModelRequest): Promise<ModelReply>;
}

/** What a role's tool looks like to the model. */
export interface ToolCard {
  readonly description: string;
  readonly input: z.ZodType;
}

/** A call that failed in a way that spoils one action, not the run. */
export class ModelError extends Error {
  override readonly name = "ModelError";
}

export interface CallTrace {
  readonly kind: "wake" | "act" | "mutate" | "amend";
  readonly mind: string;
  readonly job: string | null;
  readonly step: number | null;
  /** A wake-up's one-line thought, written before its answer; absent when the reply held none. */
  readonly thought?: string;
  readonly answer: unknown;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** One step of a single agent that holds several tools (the baseline, not a mind). */
export interface SoloCall {
  readonly system: string;
  readonly turn: string;
  /** The tools offered, by role name. */
  readonly roles: readonly string[];
  readonly job: string;
  readonly step: number;
}

export interface AnthropicModelDeps {
  readonly client: MessagesClient;
  readonly meter: SpendMeter;
  readonly prompts: PromptBook;
  readonly toolFor: (role: string) => ToolCard;
  readonly log: EngineLog;
  readonly settings?: Partial<ModelSettings>;
  /** Receives every answer, for the trace files. */
  readonly trace?: (entry: CallTrace) => void;
}

/** What a cut-off reply held, for the log: each block's type and the start of its content. */
function glimpse(reply: ModelReply): string {
  const parts = reply.content.map((block) => {
    if (block.type === "text") return `text ${JSON.stringify(block.text.slice(0, 80))}`;
    if (block.type === "tool_use") return `tool_use ${JSON.stringify(block.input).slice(0, 80)}`;
    return block.type;
  });
  return parts.join("; ") || "no content";
}

const DECIDE = "decide";
const WRITE = "write_strategy";
const strategySchema = z.object({ strategy: z.string() });
const decideTool: Anthropic.Tool = {
  name: DECIDE,
  description: "Say in one short thought what the job needs now, then whether you should act at this step.",
  strict: true,
  input_schema: strictSchema(decideSchema),
};
const writeTool: Anthropic.Tool = {
  name: WRITE,
  description: "Hand in the member's full new strategy.",
  strict: true,
  input_schema: strictSchema(strategySchema),
};

const toolUses = (reply: ModelReply) => reply.content.flatMap((block) => (block.type === "tool_use" ? [block] : []));

/** Errors that will repeat on every call until a person changes something. */
function isFatal(error: unknown): boolean {
  return (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError ||
    error instanceof Anthropic.BadRequestError ||
    error instanceof Anthropic.NotFoundError
  );
}

function describe(error: unknown): string {
  if (error instanceof Anthropic.APIError) return `API error ${error.status ?? "?"}: ${error.message.slice(0, 300)}`;
  return error instanceof Error ? error.name : "unknown error";
}

export class AnthropicModel implements ModelPort {
  private readonly settings: ModelSettings;
  private readonly limit: <T>(task: () => Promise<T>) => Promise<T>;
  private readonly cards = new Map<string, Anthropic.Tool>();

  constructor(private readonly deps: AnthropicModelDeps) {
    this.settings = { ...DEFAULT_MODEL_SETTINGS, ...deps.settings };
    this.limit = limiter(this.settings.concurrency);
  }

  private toolOf(role: string): Anthropic.Tool {
    const known = this.cards.get(role);
    if (known !== undefined) return known;
    const card = this.deps.toolFor(role);
    const tool: Anthropic.Tool = { name: role, description: card.description, strict: true, input_schema: strictSchema(card.input) };
    this.cards.set(role, tool);
    return tool;
  }

  private system(mind: Mind): string {
    return systemPrompt(this.deps.prompts, mind, this.deps.toolFor(mind.role).description);
  }

  /**
   * One metered call. Stops the run at a spend cap and whenever the API gives no answer, even after
   * the client's own retries: a mind must never pay for an outage. Only an answer that came back
   * and cannot be used (see ModelError) spoils the one action. With `keepWholeCalls`, a reply cut
   * off by the output cap is kept if a whole tool call came before the cut.
   */
  private ask(kind: CallTrace["kind"], body: ModelRequest, keepWholeCalls = false): Promise<ModelReply> {
    return this.limit(async () => {
      const cap = this.deps.meter.capReached();
      if (cap !== null) throw new StopRun(`the model spend cap for the ${cap} is reached`);
      let reply: ModelReply;
      try {
        reply = await this.deps.client.create(body);
      } catch (error) {
        throw new StopRun(`the model API ${isFatal(error) ? "refused the request" : "is unavailable"}: ${describe(error)}`);
      }
      this.deps.meter.charge(kind, reply.usage);
      if (reply.stop_reason === "refusal") throw new ModelError("the model declined to answer");
      const whole = reply.stop_reason === "max_tokens" && keepWholeCalls && toolUses(reply).length > 1;
      if (reply.stop_reason === "max_tokens" && !whole) throw new ModelError(`the answer was cut off (${glimpse(reply)})`);
      return reply;
    });
  }

  /** The input of the one tool call asked for, checked against `schema`. */
  private answer<T>(reply: ModelReply, tool: string, schema: z.ZodType<T>): T {
    const call = reply.content.find((block) => block.type === "tool_use" && block.name === tool);
    if (call === undefined || call.type !== "tool_use") throw new ModelError(`the model did not call ${tool}`);
    const parsed = schema.safeParse(call.input);
    if (!parsed.success) throw new ModelError(`the model's ${tool} call did not parse`);
    return parsed.data;
  }

  private note(kind: CallTrace["kind"], mind: Mind, view: JobView | null, reply: ModelReply, answer: unknown, thought: string | null = null): void {
    this.deps.trace?.({
      kind,
      mind: mind.id,
      job: view?.job.id ?? null,
      step: view?.step ?? null,
      ...(thought === null ? {} : { thought }),
      answer,
      inputTokens: reply.usage.input_tokens,
      outputTokens: reply.usage.output_tokens,
    });
  }

  /** Yes or no. The thought, asked for before the answer, goes to the trace only: the engine sees the answer. */
  async wake(mind: Mind, view: JobView): Promise<boolean> {
    const reply = await this.ask("wake", {
      model: this.settings.model,
      max_tokens: this.settings.wakeMaxTokens,
      thinking: { type: "disabled" },
      output_config: { effort: this.settings.effort },
      system: this.system(mind),
      messages: [{ role: "user", content: wakeTurn(this.deps.prompts, mind, view) }],
      tools: [decideTool],
      tool_choice: { type: "tool", name: DECIDE },
    });
    const { thought, act } = this.answer(reply, DECIDE, decideReplySchema);
    this.note("wake", mind, view, reply, act, oneLineThought(thought));
    return act;
  }

  /** The input for the mind's tool. The tool checks it; this only makes sure there is one call. */
  async act(mind: Mind, view: JobView): Promise<unknown> {
    const thinking = this.settings.think;
    const reply = await this.ask("act", {
      model: this.settings.model,
      max_tokens: this.settings.actMaxTokens,
      thinking: thinking ? { type: "adaptive" } : { type: "disabled" },
      output_config: { effort: this.settings.effort },
      system: this.system(mind),
      messages: [{ role: "user", content: actTurn(this.deps.prompts, mind, view) }],
      tools: [this.toolOf(mind.role)],
      tool_choice: thinking ? { type: "auto" } : { type: "tool", name: mind.role },
    });
    const input = this.answer(reply, mind.role, z.unknown());
    this.note("act", mind, view, reply, input);
    return input;
  }

  /**
   * One step of the baseline agent: the same model, effort and output cap as a mind's action, all of
   * `call.roles` offered, and one tool call played. Returns the tool's name and input. A reply with
   * several calls plays its first, as a mind's reply is read: through OpenRouter the request's
   * `disable_parallel_tool_use` does not hold, and a step lost to it would handicap the baseline.
   */
  async choose(call: SoloCall): Promise<{ role: string; input: unknown }> {
    const reply = await this.ask("act", {
      model: this.settings.model,
      max_tokens: this.settings.actMaxTokens,
      thinking: { type: "disabled" },
      output_config: { effort: this.settings.effort },
      system: call.system,
      messages: [{ role: "user", content: call.turn }],
      tools: call.roles.map((role) => this.toolOf(role)),
      tool_choice: { type: "any", disable_parallel_tool_use: true },
    }, true);
    const uses = toolUses(reply);
    // A reply cut off by the output cap ends in a call that may be unfinished; the calls before it are whole.
    const [use] = reply.stop_reason === "max_tokens" ? uses.slice(0, -1) : uses;
    if (use === undefined) throw new ModelError("the model made no tool call");
    if (!call.roles.includes(use.name)) throw new ModelError("the model called a tool that was not offered");
    if (uses.length > 1) this.deps.log.warn("several tool calls; the first is played", { job: call.job, step: call.step, calls: uses.length, cut: reply.stop_reason === "max_tokens", played: use.name });
    this.deps.trace?.({
      kind: "act",
      mind: "solo",
      job: call.job,
      step: call.step,
      answer: { role: use.name, input: use.input },
      inputTokens: reply.usage.input_tokens,
      outputTokens: reply.usage.output_tokens,
    });
    return { role: use.name, input: use.input };
  }

  private async write(kind: "mutate" | "amend", mind: Mind, instructions: string, material: string): Promise<string> {
    const thinking = this.settings.birthThink;
    const reply = await this.ask(kind, {
      model: this.settings.model,
      max_tokens: this.settings.birthMaxTokens,
      thinking: thinking ? { type: "adaptive" } : { type: "disabled" },
      output_config: { effort: thinking ? "medium" : this.settings.effort },
      system: instructions,
      messages: [{ role: "user", content: material }],
      tools: [writeTool],
      tool_choice: thinking ? { type: "auto" } : { type: "tool", name: WRITE },
    });
    const strategy = this.answer(reply, WRITE, strategySchema).strategy.trim();
    if (strategy === "") throw new ModelError("the new strategy is empty");
    if (strategy.length > this.settings.maxStrategyChars) throw new ModelError("the new strategy is too long");
    this.note(kind, mind, null, reply, strategy);
    return strategy;
  }

  mutate(parent: Mind, _context: BirthContext): Promise<string> {
    const tool = this.deps.toolFor(parent.role).description;
    return this.write("mutate", parent, this.deps.prompts.mutate, mutateTurn(parent, tool));
  }

  amend(source: Mind, context: BirthContext): Promise<string> {
    const tool = this.deps.toolFor(source.role).description;
    return this.write("amend", source, this.deps.prompts.amend, amendTurn(source, tool, context));
  }
}

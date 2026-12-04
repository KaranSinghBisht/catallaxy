import Anthropic from "@anthropic-ai/sdk";
import type { MessagesClient, ModelRequest } from "./anthropic";

/**
 * Where the minds' model calls go. Either Anthropic's own API, or OpenRouter's endpoint that speaks
 * the same Messages API (https://openrouter.ai/docs/guides/guides/claude-code-integration). The
 * request and the answer have the same shape either way, so nothing else in the model layer changes.
 */

export type ModelProvider = "anthropic" | "openrouter";

export interface ModelKeys {
  readonly ANTHROPIC_API_KEY?: string | undefined;
  readonly OPENROUTER_API_KEY?: string | undefined;
}

/** The base the SDK adds `/v1/messages` to. OpenRouter's docs give this one, not `/api/v1`. */
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

/** OpenRouter's names for the models this project calls. */
const OPENROUTER_MODELS: Readonly<Record<string, string>> = {
  "claude-haiku-5-5": "anthropic/claude-haiku-5.5",
};

/**
 * Only Anthropic serves the request, with no fallback to another host of the same model: the spend
 * meter counts at Anthropic's price, and OpenRouter guarantees this endpoint for that provider only.
 */
const ANTHROPIC_ONLY = { order: ["anthropic"], allow_fallbacks: false } as const;

/** Anthropic's own key wins when both are set. Null when neither is. */
export function providerOf(keys: ModelKeys): ModelProvider | null {
  if (keys.ANTHROPIC_API_KEY !== undefined) return "anthropic";
  return keys.OPENROUTER_API_KEY === undefined ? null : "openrouter";
}

export function requireProvider(keys: ModelKeys): ModelProvider {
  const provider = providerOf(keys);
  if (provider === null) throw new Error("no model key: set ANTHROPIC_API_KEY or OPENROUTER_API_KEY in .env (or use --model scripted where a command offers it)");
  return provider;
}

/** The same request as OpenRouter wants it: its name for the model, and Anthropic as the only provider. */
export function openRouterRequest(body: ModelRequest): ModelRequest & { readonly provider: typeof ANTHROPIC_ONLY } {
  const model = Object.hasOwn(OPENROUTER_MODELS, body.model) ? OPENROUTER_MODELS[body.model] : undefined;
  if (model === undefined) throw new Error(`no OpenRouter name is known for the model ${body.model}`);
  return { ...body, model, provider: ANTHROPIC_ONLY };
}

export interface ClientOptions {
  /** For tests: a local stand-in for OpenRouter. */
  readonly openRouterBaseUrl?: string;
  /** The SDK retries rate limits and server errors this many times. */
  readonly maxRetries?: number;
}

/** The real client for whichever key is set. Keys come from the environment and are never logged. */
export function modelClient(keys: ModelKeys, options: ClientOptions = {}): MessagesClient {
  const maxRetries = options.maxRetries ?? 6;
  if (requireProvider(keys) === "anthropic") {
    const client = new Anthropic({ apiKey: keys.ANTHROPIC_API_KEY, maxRetries });
    return { create: (body) => client.messages.create(body) };
  }
  // A bearer token, as OpenRouter asks; passing it also stops the SDK reading ANTHROPIC_API_KEY.
  const client = new Anthropic({ baseURL: options.openRouterBaseUrl ?? OPENROUTER_BASE_URL, authToken: keys.OPENROUTER_API_KEY, maxRetries });
  return { create: (body) => client.messages.create(openRouterRequest(body)) };
}

/** For the run's first line: which service answers. */
export function providerLabel(provider: ModelProvider): string {
  return provider === "anthropic" ? "the Anthropic API" : "OpenRouter (Anthropic as the only provider)";
}

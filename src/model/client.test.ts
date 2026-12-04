import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelRequest } from "./anthropic";
import { modelClient, openRouterRequest, providerOf, requireProvider } from "./client";

const request: ModelRequest = { model: "claude-haiku-5-5", max_tokens: 16, messages: [{ role: "user", content: "hi" }] };

describe("which service answers", () => {
  it("prefers Anthropic's own key, then OpenRouter's, and says so when there is neither", () => {
    expect(providerOf({ ANTHROPIC_API_KEY: "a", OPENROUTER_API_KEY: "o" })).toBe("anthropic");
    expect(providerOf({ OPENROUTER_API_KEY: "o" })).toBe("openrouter");
    expect(providerOf({})).toBeNull();
    expect(() => requireProvider({})).toThrow(/ANTHROPIC_API_KEY or OPENROUTER_API_KEY/);
  });
});

describe("a request for OpenRouter", () => {
  it("uses OpenRouter's model name and allows Anthropic only, leaving the original alone", () => {
    const sent = openRouterRequest(request);
    expect(sent).toMatchObject({ model: "anthropic/claude-haiku-5.5", max_tokens: 16, provider: { order: ["anthropic"], allow_fallbacks: false } });
    expect(request.model).toBe("claude-haiku-5-5");
    expect("provider" in request).toBe(false);
  });

  it("refuses a model it has no OpenRouter name for", () => {
    expect(() => openRouterRequest({ ...request, model: "some-other-model" })).toThrow(/no OpenRouter name/);
    expect(() => openRouterRequest({ ...request, model: "__proto__" })).toThrow(/no OpenRouter name/);
  });
});

describe("the client for an OpenRouter key", () => {
  let server: Server | undefined;
  afterEach(() => {
    vi.unstubAllEnvs();
    server?.close();
    server = undefined;
  });

  /** A local stand-in that records what it was sent and answers like the Messages API. */
  async function standIn(): Promise<{ url: string; seen: { path: string; headers: IncomingHttpHeaders; body: unknown }[] }> {
    const seen: { path: string; headers: IncomingHttpHeaders; body: unknown }[] = [];
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        seen.push({ path: req.url ?? "", headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({
          id: "msg_1", type: "message", role: "assistant", model: "anthropic/claude-haiku-5.5", stop_reason: "end_turn", stop_sequence: null,
          content: [{ type: "text", text: "hello" }], usage: { input_tokens: 12, output_tokens: 18 },
        }));
      });
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}/api`, seen };
  }

  it("posts to /api/v1/messages with the key as a bearer token, and never sends an Anthropic key from the environment", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "env-anthropic-key");
    const { url, seen } = await standIn();
    const client = modelClient({ OPENROUTER_API_KEY: "openrouter-test-key" }, { openRouterBaseUrl: url, maxRetries: 0 });
    const reply = await client.create(request);
    expect(reply.usage).toMatchObject({ input_tokens: 12, output_tokens: 18 });
    expect(seen).toHaveLength(1);
    const [call] = seen;
    expect(call?.path).toBe("/api/v1/messages");
    expect(call?.headers.authorization).toBe("Bearer openrouter-test-key");
    expect(JSON.stringify(call?.headers)).not.toContain("env-anthropic-key");
    expect(call?.body).toMatchObject({ model: "anthropic/claude-haiku-5.5", provider: { order: ["anthropic"], allow_fallbacks: false }, max_tokens: 16 });
  });
});

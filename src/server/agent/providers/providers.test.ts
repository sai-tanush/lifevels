import http from "node:http";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { AgentProviderId } from "@/lib/agent-models";
import { chatWithProvider, ProviderError, type ChatRequest } from "./index";

type Captured = { method?: string; url?: string; headers: http.IncomingHttpHeaders; body: unknown };

function startServer(
  handler: (captured: Captured, res: http.ServerResponse, index: number) => void,
): Promise<{ url: string; captures: Captured[]; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const captures: Captured[] = [];
    let index = 0;
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let body: unknown = null;
        try {
          body = raw ? JSON.parse(raw) : null;
        } catch {
          body = raw;
        }
        const captured = { method: req.method, url: req.url, headers: req.headers, body };
        captures.push(captured);
        handler(captured, res, index);
        index += 1;
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        captures,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  delete process.env.AGENT_ALLOW_PRIVATE_BASE_URL;
  while (closers.length > 0) {
    const close = closers.pop();
    if (close) await close();
  }
});
afterAll(() => {
  delete process.env.AGENT_ALLOW_PRIVATE_BASE_URL;
});

const KEY = "sk-test-secret-key-987654321";

const baseRequest: ChatRequest = {
  system: "You are a careful assistant.",
  messages: [{ role: "user", content: "Add a task to buy milk" }],
  tools: [
    {
      name: "add_task",
      description: "Add a task",
      inputSchema: {
        type: "object",
        properties: { title: { type: "string" } },
        required: ["title"],
      },
    },
  ],
};

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function configFor(provider: AgentProviderId, baseUrl: string) {
  return {
    provider,
    apiKey: KEY,
    model: provider === "gemini" ? "gemini-test" : "test-model",
    baseUrl:
      provider === "openai" || provider === "openai_compatible"
        ? `${baseUrl}/v1`
        : provider === "gemini"
          ? `${baseUrl}/v1beta`
          : baseUrl,
  };
}

const successCases: Array<{
  provider: AgentProviderId;
  expectedPath: string;
  authHeader: string;
}> = [
  { provider: "anthropic", expectedPath: "/v1/messages", authHeader: "x-api-key" },
  { provider: "openai", expectedPath: "/v1/chat/completions", authHeader: "authorization" },
  { provider: "gemini", expectedPath: "/v1beta/models/gemini-test:generateContent", authHeader: "x-goog-api-key" },
  { provider: "openai_compatible", expectedPath: "/v1/chat/completions", authHeader: "authorization" },
];

function successResponse(provider: AgentProviderId) {
  if (provider === "anthropic") {
    return {
      content: [{ type: "text", text: "Hello from Claude" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 12, output_tokens: 4 },
    };
  }
  if (provider === "gemini") {
    return {
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Hello from Gemini" }] } }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4, totalTokenCount: 16 },
    };
  }
  return {
    choices: [{ finish_reason: "stop", message: { role: "assistant", content: "Hello from OpenAI" } }],
    usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
  };
}

describe("provider adapters", () => {
  it.each(successCases)("$provider sends the right shape and parses success", async ({ provider, expectedPath, authHeader }) => {
    if (provider === "openai_compatible") process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    const server = await startServer((captured, res) => {
      json(res, 200, successResponse(provider));
      return captured;
    });
    closers.push(server.close);
    const result = await chatWithProvider(baseRequest, configFor(provider, server.url));
    expect(result.text).toMatch(/Hello from/);
    expect(result.toolCalls).toEqual([]);
    expect(result.usage.totalTokens).toBe(16);
    const captured = server.captures[0];
    expect(captured.url).toBe(expectedPath);
    expect(String(captured.headers[authHeader])).toContain(KEY);
    const body = captured.body as Record<string, unknown>;
    if (provider !== "gemini") {
      expect(body.model).toBe("test-model");
    }
    if (provider === "anthropic") {
      expect(body.system).toBe(baseRequest.system);
      expect((body.tools as Array<{ input_schema: unknown }>)[0].input_schema).toEqual(baseRequest.tools[0].inputSchema);
      expect((body.messages as Array<{ role: string }>)[0].role).toBe("user");
    } else if (provider === "gemini") {
      expect((body.systemInstruction as { parts: Array<{ text: string }> }).parts[0].text).toBe(baseRequest.system);
      expect(
        ((body.tools as Array<{ functionDeclarations: Array<{ name: string }> }>)[0])?.functionDeclarations[0].name,
      ).toBe("add_task");
      expect((body.contents as Array<{ role: string }>)[0].role).toBe("user");
    } else {
      const messages = body.messages as Array<{ role: string; content: string }>;
      expect(messages[0]).toEqual({ role: "system", content: baseRequest.system });
      expect(messages[1]).toEqual({ role: "user", content: "Add a task to buy milk" });
      const tools = body.tools as Array<{ type: string; function: { name: string } }>;
      expect(tools[0].type).toBe("function");
      expect(tools[0].function.name).toBe("add_task");
      expect(body.tool_choice).toBe("auto");
    }
  });

  it.each(successCases)("$provider round-trips a tool call and tool result", async ({ provider }) => {
    if (provider === "openai_compatible") process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    const server = await startServer((captured, res, index) => {
      if (index === 0) {
        if (provider === "anthropic") {
          json(res, 200, {
            content: [{ type: "tool_use", id: "toolu_1", name: "add_task", input: { title: "Buy milk" } }],
            stop_reason: "tool_use",
            usage: { input_tokens: 10, output_tokens: 5 },
          });
        } else if (provider === "gemini") {
          json(res, 200, {
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ functionCall: { name: "add_task", args: { title: "Buy milk" } } }] },
              },
            ],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
          });
        } else {
          json(res, 200, {
            choices: [
              {
                finish_reason: "tool_calls",
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: { name: "add_task", arguments: JSON.stringify({ title: "Buy milk" }) },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          });
        }
        return;
      }
      json(res, 200, successResponse(provider));
    });
    closers.push(server.close);
    const config = configFor(provider, server.url);
    const first = await chatWithProvider(baseRequest, config);
    expect(first.toolCalls).toHaveLength(1);
    expect(first.toolCalls[0].name).toBe("add_task");
    expect(first.toolCalls[0].args).toEqual({ title: "Buy milk" });
    const callId = first.toolCalls[0].id;
    expect(callId.length).toBeGreaterThan(0);
    const followUp: ChatRequest = {
      ...baseRequest,
      messages: [
        ...baseRequest.messages,
        { role: "assistant", content: "", toolCalls: [first.toolCalls[0]] },
        { role: "tool", toolCallId: callId, name: "add_task", content: "proposal created" },
      ],
    };
    const second = await chatWithProvider(followUp, config);
    expect(second.text).toMatch(/Hello from/);
    const secondBody = server.captures[1].body as Record<string, unknown>;
    if (provider === "anthropic") {
      const messages = secondBody.messages as Array<{ role: string; content: unknown }>;
      const assistant = messages.find((m) => m.role === "assistant");
      expect(JSON.stringify(assistant?.content)).toContain("tool_use");
      const toolResult = messages[messages.length - 1];
      expect(toolResult.role).toBe("user");
      expect(JSON.stringify(toolResult.content)).toContain("tool_result");
      expect(JSON.stringify(toolResult.content)).toContain(callId);
    } else if (provider === "gemini") {
      const contents = secondBody.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
      const modelTurn = contents.find((c) => c.role === "model");
      expect(JSON.stringify(modelTurn?.parts)).toContain("functionCall");
      const userTurn = contents[contents.length - 1];
      expect(userTurn.role).toBe("user");
      const responsePart = userTurn.parts.find((p) => "functionResponse" in p) as
        | { functionResponse: { name: string; response: { result: string } } }
        | undefined;
      expect(responsePart?.functionResponse.name).toBe("add_task");
      expect(responsePart?.functionResponse.response.result).toBe("proposal created");
    } else {
      const messages = secondBody.messages as Array<{ role: string; content?: string; tool_calls?: unknown; tool_call_id?: string }>;
      const assistant = messages.find((m) => m.role === "assistant");
      expect(assistant?.tool_calls).toBeTruthy();
      const toolMessage = messages.find((m) => m.role === "tool");
      expect(toolMessage?.tool_call_id).toBe(callId);
      expect(toolMessage?.content).toBe("proposal created");
    }
  });

  it.each(successCases)("$provider maps 401, 429 and 500 plainly without leaking the key", async ({ provider }) => {
    if (provider === "openai_compatible") process.env.AGENT_ALLOW_PRIVATE_BASE_URL = "1";
    for (const status of [401, 429, 500] as const) {
      const server = await startServer((captured, res) => {
        json(res, status, { error: { message: `bad request with ${KEY} ${JSON.stringify(captured.headers)}` } });
      });
      closers.push(server.close);
      let caught: unknown;
      try {
        await chatWithProvider(baseRequest, configFor(provider, server.url));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ProviderError);
      const error = caught as ProviderError;
      expect(error.code).toBe(status === 401 ? "invalid_key" : status === 429 ? "rate_limited" : "provider_error");
      expect(error.message).not.toContain(KEY);
    }
  });

  it("maps a model without tool support to a plain message", async () => {
    const server = await startServer((_captured, res) => {
      json(res, 400, { error: { message: "tools are not supported for this model" } });
    });
    closers.push(server.close);
    await expect(
      chatWithProvider(baseRequest, configFor("openai", server.url)),
    ).rejects.toMatchObject({
      code: "no_tool_support",
      message: "This model doesn't support tools. Choose a model that supports tool calling.",
    });
  });

  it("rejects an openai_compatible localhost base URL without the private flag", async () => {
    const server = await startServer((_captured, res) => json(res, 200, successResponse("openai_compatible")));
    closers.push(server.close);
    await expect(
      chatWithProvider(baseRequest, { ...configFor("openai_compatible", server.url) }),
    ).rejects.toThrow(/https|localhost|private/i);
  });
});

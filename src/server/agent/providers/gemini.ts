import {
  mapProviderHttpError,
  normalizeUsage,
  ProviderError,
  type ChatRequest,
  type ChatResponse,
  type ChatToolCall,
} from "./types";
import { fetchWithLimits, ProviderNetworkError } from "../ssrf";

export const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/**
 * Pure mapping to Gemini generateContent. Verified against the official docs
 * (https://ai.google.dev/api/generate-content): POST /v1beta/models/{model}:generateContent,
 * x-goog-api-key header, systemInstruction, contents[].role user/model,
 * tools[].functionDeclarations, functionCall/functionResponse parts and
 * usageMetadata promptTokenCount/candidatesTokenCount/totalTokenCount.
 */

const GEMINI_SCHEMA_KEYS = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
]);

function sanitizeGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(sanitizeGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  const record = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (Array.isArray(record.type) && record.type.includes("null")) {
    const rest = record.type.filter((item) => item !== "null");
    out.type = rest.length === 1 ? rest[0] : rest;
    out.nullable = true;
  }
  for (const [key, value] of Object.entries(record)) {
    if (!GEMINI_SCHEMA_KEYS.has(key)) continue;
    if (key === "properties" && value && typeof value === "object" && !Array.isArray(value)) {
      const props: Record<string, unknown> = {};
      for (const [name, propSchema] of Object.entries(value as Record<string, unknown>)) {
        props[name] = sanitizeGeminiSchema(propSchema);
      }
      out.properties = props;
    } else if (key === "items") {
      out.items = sanitizeGeminiSchema(value);
    } else if (key === "enum" && Array.isArray(value)) {
      out.enum = value.map(String);
    } else if (value !== undefined && value !== null) {
      out[key] = value;
    }
  }
  return out;
}

export function buildGeminiRequest(
  request: ChatRequest,
  model: string,
): { urlPath: string; body: Record<string, unknown> } {
  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
  let pendingToolParts: Array<Record<string, unknown>> = [];
  const flushTools = () => {
    if (pendingToolParts.length === 0) return;
    contents.push({ role: "user", parts: pendingToolParts });
    pendingToolParts = [];
  };
  for (const message of request.messages) {
    if (message.role === "tool") {
      pendingToolParts.push({
        functionResponse: {
          name: message.name,
          ...(message.toolCallId ? { id: message.toolCallId } : {}),
          response: { result: message.content },
        },
      });
      continue;
    }
    flushTools();
    if (message.role === "user") {
      contents.push({ role: "user", parts: [{ text: message.content }] });
    } else {
      const parts: Array<Record<string, unknown>> = [];
      if (message.content) parts.push({ text: message.content });
      for (const call of message.toolCalls ?? []) {
        parts.push({
          functionCall: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            args: call.args ?? {},
          },
        });
      }
      contents.push({ role: "model", parts: parts.length > 0 ? parts : [{ text: "" }] });
    }
  }
  flushTools();
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: request.system }] },
    contents,
  };
  if (request.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: sanitizeGeminiSchema(tool.inputSchema),
        })),
      },
    ];
  }
  if (request.maxTokens) {
    body.generationConfig = { maxOutputTokens: request.maxTokens };
  }
  return {
    urlPath: `/models/${encodeURIComponent(model)}:generateContent`,
    body,
  };
}

export function parseGeminiResponse(json: unknown): ChatResponse {
  const root = (json ?? {}) as {
    candidates?: Array<{
      finishReason?: string;
      content?: {
        parts?: Array<{
          text?: string;
          thought?: boolean;
          functionCall?: { id?: string; name?: string; args?: unknown };
        }>;
      };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };
  const candidate = root.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) throw new ProviderError("bad_response");
  let text = "";
  const toolCalls: ChatToolCall[] = [];
  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    if (typeof part.text === "string" && !part.thought) text += part.text;
    if (part.functionCall && typeof part.functionCall.name === "string") {
      const args =
        part.functionCall.args &&
        typeof part.functionCall.args === "object" &&
        !Array.isArray(part.functionCall.args)
          ? (part.functionCall.args as Record<string, unknown>)
          : {};
      toolCalls.push({
        id: part.functionCall.id ?? `gemini_call_${toolCalls.length}`,
        name: part.functionCall.name,
        args,
      });
    }
  }
  return {
    text,
    toolCalls,
    usage: normalizeUsage(
      root.usageMetadata?.promptTokenCount,
      root.usageMetadata?.candidatesTokenCount,
      root.usageMetadata?.totalTokenCount,
    ),
    stopReason: candidate?.finishReason,
  };
}

export async function chatGemini(
  request: ChatRequest,
  config: { apiKey: string; model: string; baseUrl?: string; signal?: AbortSignal },
): Promise<ChatResponse> {
  const base = (config.baseUrl ?? GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, "");
  const built = buildGeminiRequest(request, config.model);
  const url = `${base}${built.urlPath}`;
  let result: Awaited<ReturnType<typeof fetchWithLimits>>;
  try {
    result = await fetchWithLimits(
      url,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": config.apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(built.body),
      },
      { signal: config.signal ?? request.signal },
    );
  } catch (error) {
    if (error instanceof ProviderNetworkError) {
      throw new ProviderError(/too long/i.test(error.message) ? "timeout" : "network", 504);
    }
    throw error;
  }
  if (!result.ok) throw mapProviderHttpError(result.status, result.text);
  let json: unknown;
  try {
    json = JSON.parse(result.text);
  } catch {
    throw new ProviderError("bad_response");
  }
  return parseGeminiResponse(json);
}

import type { McpCatalog, McpSessionConfig } from "@/lib/mcp-inspector";

export class McpApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "McpApiError";
    this.code = code;
  }
}

export async function connectMcpSession(config: McpSessionConfig, signal: AbortSignal) {
  return postJson<{ sessionId: string } & McpCatalog>("/api/mcp/sessions", config, signal);
}

export function disconnectMcpSession(sessionId: string) {
  void fetch(`/api/mcp/sessions/${sessionId}`, { method: "DELETE", keepalive: true }).catch(() => {});
}

export async function callMcpTool(sessionId: string, name: string, args: Record<string, unknown>, signal: AbortSignal) {
  return postJson<ToolResult>(`/api/mcp/sessions/${sessionId}`, { action: "tool", name, arguments: args }, signal);
}

export async function readMcpResource(sessionId: string, uri: string, signal: AbortSignal) {
  return postJson<ResourceResult>(`/api/mcp/sessions/${sessionId}`, { action: "resource", uri }, signal);
}

export async function getMcpPrompt(sessionId: string, name: string, args: Record<string, string>, signal: AbortSignal) {
  return postJson<PromptResult>(`/api/mcp/sessions/${sessionId}`, { action: "prompt", name, arguments: args }, signal);
}

type ToolResult = {
  isError: boolean;
  content: unknown;
  structuredContent?: unknown;
};

type ResourceResult = {
  contents: Array<{ uri: string; mimeType?: string; text?: string; binaryBytes?: number }>;
};

type PromptResult = {
  description?: string;
  messages: unknown;
};

async function postJson<T>(url: string, body: unknown, signal: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new McpApiError("upstream", "요청을 처리하지 못했습니다. 다시 시도하세요.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
      ? payload.message
      : "요청을 처리하지 못했습니다. 다시 시도하세요.";
    const code = payload && typeof payload === "object" && "code" in payload && typeof payload.code === "string"
      ? payload.code
      : "upstream";
    throw new McpApiError(code, message);
  }
  return payload as T;
}

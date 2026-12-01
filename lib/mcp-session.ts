import {
  Client,
  ProtocolError,
  ProtocolErrorCode,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { McpCatalog, McpSessionConfig } from "@/lib/mcp-inspector";

const SESSION_TTL_MS = 30 * 60 * 1000;

type SessionRecord = {
  client: Client;
  touchedAt: number;
};

type SessionStore = Map<string, SessionRecord>;

const globalStore = globalThis as typeof globalThis & { __mcpSessions?: SessionStore };
const sessions: SessionStore = globalStore.__mcpSessions ?? new Map();
globalStore.__mcpSessions = sessions;

export class McpSessionError extends Error {
  readonly code: "invalid_request" | "not_found" | "upstream";
  readonly status: number;

  constructor(code: McpSessionError["code"], message: string, status: number) {
    super(message);
    this.name = "McpSessionError";
    this.code = code;
    this.status = status;
  }
}

export async function openMcpSession(config: McpSessionConfig, signal: AbortSignal) {
  sweepSessions();
  const client = new Client({ name: "ai-chat-app", version: "0.1.0" });
  const transport = createTransport(config);
  if (transport instanceof StdioClientTransport) transport.stderr?.on("data", () => {});

  try {
    await client.connect(transport);
    throwIfAborted(signal);
    const catalog = await loadCatalog(client, signal);
    throwIfAborted(signal);
    const sessionId = crypto.randomUUID();
    sessions.set(sessionId, { client, touchedAt: Date.now() });
    return { sessionId, ...catalog };
  } catch (error) {
    await client.close().catch(() => {});
    if (isAbortError(error) || signal.aborted) throw error;
    console.error("mcp connect failed", errorCode(error));
    throw new McpSessionError("upstream", "서버에 연결하지 못했습니다. 다시 시도하세요.", 502);
  }
}

export async function closeMcpSession(sessionId: string) {
  const session = sessions.get(sessionId);
  if (!session) return;
  sessions.delete(sessionId);
  await session.client.close().catch(() => {});
}

export async function listMcpToolDefinitions(sessionId: string, signal: AbortSignal) {
  const client = requireSession(sessionId);
  try {
    const result = await client.listTools(undefined, { signal });
    return result.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: tool.inputSchema,
    }));
  } catch (error) {
    if (isMissingCapability(error)) return [];
    throw mapCallError(error, signal, "도구 목록을 가져오지 못했습니다. 다시 시도하세요.");
  }
}

export async function callMcpTool(
  sessionId: string,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
) {
  const client = requireSession(sessionId);
  try {
    const result = await client.callTool({ name, arguments: args }, { signal });
    return {
      isError: result.isError === true,
      content: result.content,
      structuredContent: result.structuredContent,
    };
  } catch (error) {
    throw mapCallError(error, signal, "도구를 실행하지 못했습니다. 다시 시도하세요.");
  }
}

export async function readMcpResource(sessionId: string, uri: string, signal: AbortSignal) {
  const client = requireSession(sessionId);
  try {
    const result = await client.readResource({ uri }, { signal });
    return {
      contents: result.contents.map((item) => {
        const mimeType = "mimeType" in item && typeof item.mimeType === "string" ? item.mimeType : undefined;
        if ("text" in item && typeof item.text === "string") return { uri: item.uri, mimeType, text: item.text };
        if ("blob" in item && typeof item.blob === "string") {
          return { uri: item.uri, mimeType, binaryBytes: Math.floor((item.blob.length * 3) / 4) };
        }
        return { uri: item.uri, mimeType };
      }),
    };
  } catch (error) {
    throw mapCallError(error, signal, "리소스를 읽지 못했습니다. 다시 시도하세요.");
  }
}

export async function getMcpPrompt(
  sessionId: string,
  name: string,
  args: Record<string, string>,
  signal: AbortSignal,
) {
  const client = requireSession(sessionId);
  try {
    const result = await client.getPrompt({ name, arguments: args }, { signal });
    return { description: result.description, messages: result.messages };
  } catch (error) {
    throw mapCallError(error, signal, "프롬프트를 가져오지 못했습니다. 다시 시도하세요.");
  }
}

function createTransport(config: McpSessionConfig) {
  if (config.transport === "stdio") {
    return new StdioClientTransport({
      command: config.command,
      args: config.args,
      env: toRecord(config.env),
      stderr: "pipe",
    });
  }
  return new StreamableHTTPClientTransport(new URL(config.url), {
    requestInit: { headers: toRecord(config.headers) },
  });
}

async function loadCatalog(client: Client, signal: AbortSignal): Promise<McpCatalog> {
  const [tools, resources, prompts] = await Promise.all([
    listOrEmpty(async () => (await client.listTools(undefined, { signal })).tools),
    listOrEmpty(async () => (await client.listResources(undefined, { signal })).resources),
    listOrEmpty(async () => (await client.listPrompts(undefined, { signal })).prompts),
  ]);
  return {
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: { ...tool.inputSchema },
    })),
    resources: resources.map((resource) => ({
      uri: resource.uri,
      name: resource.name,
      description: resource.description ?? "",
      mimeType: resource.mimeType ?? "",
    })),
    prompts: prompts.map((prompt) => ({
      name: prompt.name,
      description: prompt.description ?? "",
      arguments: (prompt.arguments ?? []).map((argument) => ({
        name: argument.name,
        description: argument.description ?? "",
        required: argument.required === true,
      })),
    })),
  };
}

async function listOrEmpty<T>(load: () => Promise<T[]>) {
  try {
    return await load();
  } catch (error) {
    if (isMissingCapability(error)) return [];
    throw error;
  }
}

function requireSession(sessionId: string) {
  sweepSessions();
  const session = sessions.get(sessionId);
  if (!session) throw new McpSessionError("not_found", "연결이 없습니다. 다시 연결하세요.", 404);
  session.touchedAt = Date.now();
  return session.client;
}

function sweepSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.touchedAt <= SESSION_TTL_MS) continue;
    sessions.delete(id);
    void session.client.close().catch(() => {});
  }
}

function toRecord(pairs: { key: string; value: string }[]) {
  return Object.fromEntries(pairs.filter((pair) => pair.key.trim()).map((pair) => [pair.key.trim(), pair.value]));
}

function mapCallError(error: unknown, signal: AbortSignal, message: string) {
  if (isAbortError(error) || signal.aborted) return error;
  console.error("mcp call failed", errorCode(error));
  if (error instanceof McpSessionError) return error;
  return new McpSessionError("upstream", message, 502);
}

function isMissingCapability(error: unknown) {
  return ProtocolError.isInstance(error) && error.code === ProtocolErrorCode.MethodNotFound;
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("The operation was aborted.", "AbortError");
}

function errorCode(error: unknown) {
  if (ProtocolError.isInstance(error)) return error.code;
  return error instanceof Error ? error.name : "unknown";
}

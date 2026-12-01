import {
  FunctionCallingConfigMode,
  type Content,
  type FunctionDeclaration,
  type GoogleGenAI,
  type Part,
} from "@google/genai";
import { McpSessionError, callMcpTool, listMcpToolDefinitions } from "@/lib/mcp-session";

type Send = (payload: unknown) => void;

type ToolRoute = {
  sessionId: string;
  toolName: string;
};

const MAX_TOOL_ROUNDS = 2;
const MAX_OUTPUT = 8000;

const TOOL_INSTRUCTION =
  "연결된 도구가 질문에 필요하면 먼저 호출하세요. 사용자에게 보이는 답은 도구 결과를 근거로 작성하세요.";

export async function answerWithMcp(options: {
  ai: GoogleGenAI;
  model: string;
  contents: Content[];
  sessionIds: string[];
  signal: AbortSignal;
  send: Send;
}): Promise<boolean | null> {
  const loaded = await loadTools(options.sessionIds, options.signal);
  if (loaded.declarations.length === 0) return null;

  const contents = [...options.contents];
  const tools = [{ functionDeclarations: loaded.declarations }];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const response = await options.ai.models.generateContent({
      model: options.model,
      contents,
      config: {
        abortSignal: options.signal,
        systemInstruction: TOOL_INSTRUCTION,
        tools,
        automaticContinuation: false,
      },
    });
    const calls = (response.functionCalls ?? []).filter((call) => typeof call.name === "string" && call.name);
    if (calls.length === 0) {
      const text = readText(response);
      if (text) options.send({ type: "delta", text });
      return text.length > 0;
    }

    const modelContent = response.candidates?.[0]?.content;
    contents.push(
      modelContent ?? {
        role: "model",
        parts: calls.map((call) => ({ functionCall: call })),
      },
    );

    const parts: Part[] = [];
    for (const call of calls) {
      const name = call.name ?? "";
      const args = isRecord(call.args) ? call.args : {};
      const route = loaded.routes.get(name);
      const cardId = crypto.randomUUID();
      const visibleName = route?.toolName ?? name;
      const visibleArgs = cardArguments(args);
      options.send({ type: "tool", id: cardId, name: visibleName, arguments: visibleArgs, status: "running" });
      const output = await runTool(route, args, options.signal);
      options.send({
        type: "tool",
        id: cardId,
        name: visibleName,
        arguments: visibleArgs,
        status: output.ok ? "done" : "error",
      });
      parts.push({
        functionResponse: {
          name,
          id: call.id,
          response: output.ok ? { output: output.text } : { error: output.text },
        },
      });
    }
    contents.push({ role: "user", parts });
  }

  return streamAnswer(options.ai, options.model, contents, options.signal, options.send);
}

async function streamAnswer(
  ai: GoogleGenAI,
  model: string,
  contents: Content[],
  signal: AbortSignal,
  send: Send,
) {
  const response = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      abortSignal: signal,
      systemInstruction: TOOL_INSTRUCTION,
      toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } },
    },
  });
  let wroteText = false;
  for await (const chunk of response) {
    if (signal.aborted) break;
    const text = readText(chunk);
    if (!text) continue;
    wroteText = true;
    send({ type: "delta", text });
  }
  return wroteText;
}

async function loadTools(sessionIds: string[], signal: AbortSignal) {
  const declarations: FunctionDeclaration[] = [];
  const routes = new Map<string, ToolRoute>();
  const used = new Set<string>();

  for (const sessionId of sessionIds) {
    let tools: Awaited<ReturnType<typeof listMcpToolDefinitions>>;
    try {
      tools = await listMcpToolDefinitions(sessionId, signal);
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
      continue;
    }
    for (const tool of tools) {
      const alias = geminiName(tool.name, used);
      routes.set(alias, { sessionId, toolName: tool.name });
      declarations.push({
        name: alias,
        description: tool.description || tool.name,
        parametersJsonSchema: parametersOf(tool.inputSchema),
      });
    }
  }

  return { declarations, routes };
}

async function runTool(route: ToolRoute | undefined, args: Record<string, unknown>, signal: AbortSignal) {
  if (!route) return { ok: false, text: "알 수 없는 도구입니다." };
  try {
    const result = await callMcpTool(route.sessionId, route.toolName, args, signal);
    const text = toolText(result).slice(0, MAX_OUTPUT) || (result.isError ? "도구가 실패했습니다." : "결과가 비어 있습니다.");
    return { ok: result.isError !== true, text };
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
    const text = error instanceof McpSessionError ? error.message : "도구를 실행하지 못했습니다.";
    return { ok: false, text };
  }
}

function toolText(result: { content: unknown; structuredContent?: unknown }) {
  const lines: string[] = [];
  if (Array.isArray(result.content)) {
    for (const item of result.content) {
      if (!isRecord(item) || typeof item.type !== "string") continue;
      if (item.type === "text" && typeof item.text === "string") lines.push(item.text);
      else if (item.type === "image") lines.push("이미지 결과가 있습니다.");
      else lines.push(`${item.type} 결과가 있습니다.`);
    }
  }
  if (lines.length === 0 && result.structuredContent !== undefined) {
    try {
      lines.push(JSON.stringify(result.structuredContent));
    } catch {
      lines.push("구조화된 결과가 있습니다.");
    }
  }
  return lines.join("\n");
}

function parametersOf(schema: unknown) {
  if (!isRecord(schema)) return { type: "object", properties: {} };
  const next = { ...schema };
  delete next.$schema;
  if (typeof next.type !== "string") next.type = "object";
  return next;
}

function geminiName(raw: string, used: Set<string>) {
  let name = raw.replace(/[^A-Za-z0-9_.:-]/g, "_");
  if (!/^[A-Za-z_]/.test(name)) name = `t_${name}`;
  name = name.slice(0, 120) || "tool";
  let unique = name;
  let suffix = 2;
  while (used.has(unique)) {
    unique = `${name.slice(0, 110)}_${suffix}`;
    suffix += 1;
  }
  used.add(unique);
  return unique;
}

function cardArguments(args: Record<string, unknown>): Record<string, unknown> {
  try {
    const text = JSON.stringify(args);
    if (text.length <= 4000) return args;
    return { note: "매개변수가 길어 일부만 표시합니다.", preview: text.slice(0, 4000) };
  } catch {
    return {};
  }
}

function readText(response: { text?: string }) {
  try {
    return response.text ?? "";
  } catch {
    return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

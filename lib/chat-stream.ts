import { ChatRequestError, readChatError, type ChatToolUse, type ChatTurn } from "@/lib/chat";

type StreamHandlers = {
  signal: AbortSignal;
  sessionIds: string[];
  onDelta: (text: string) => void;
  onTool: (tool: ChatToolUse) => void;
};

export async function streamChat(messages: ChatTurn[], handlers: StreamHandlers): Promise<void> {
  const response = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, mcpSessionIds: handlers.sessionIds }),
    signal: handlers.signal,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw (
      readChatError(payload) ??
      new ChatRequestError("upstream", "응답을 가져오지 못했습니다. 다시 시도하세요.")
    );
  }

  if (!response.body) {
    throw new ChatRequestError("upstream", "응답을 가져오지 못했습니다. 다시 시도하세요.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (!handlers.signal.aborted) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const event of events) {
      const payload = readEvent(event);
      if (!payload) continue;
      if (payload.type === "delta") handlers.onDelta(payload.text);
      if (payload.type === "tool") handlers.onTool(payload.tool);
      if (payload.type === "error") throw new ChatRequestError(payload.code, payload.message);
    }

    if (done) break;
  }
}

function readTool(value: object): ChatToolUse | null {
  const id = "id" in value && typeof value.id === "string" ? value.id : "";
  const name = "name" in value && typeof value.name === "string" ? value.name : "";
  const status = "status" in value ? value.status : undefined;
  const args = "arguments" in value ? value.arguments : undefined;
  if (!id || !name || (status !== "running" && status !== "done" && status !== "error")) return null;
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  return { id, name, status, arguments: args as Record<string, unknown> };
}

function readEvent(raw: string):
  | { type: "delta"; text: string }
  | { type: "tool"; tool: ChatToolUse }
  | { type: "error"; code: ChatRequestError["code"]; message: string }
  | { type: "done" }
  | null {
  const data = raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!data) return null;

  try {
    const payload = JSON.parse(data) as unknown;
    if (!payload || typeof payload !== "object" || !("type" in payload)) return null;
    if (payload.type === "done") return { type: "done" };
    if (payload.type === "delta" && "text" in payload && typeof payload.text === "string") {
      return { type: "delta", text: payload.text };
    }
    if (payload.type === "tool") {
      const tool = readTool(payload);
      if (!tool) return null;
      return { type: "tool", tool };
    }
    if (payload.type === "error") {
      const error = readChatError(payload);
      if (!error) return null;
      return { type: "error", code: error.code, message: error.message };
    }
    return null;
  } catch {
    return null;
  }
}

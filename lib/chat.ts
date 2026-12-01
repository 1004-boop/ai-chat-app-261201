export const CHAT_STORAGE_KEY = "ai-chat-session";

export const CHAT_ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "rate_limited",
  "upstream",
  "invalid_request",
  "unavailable",
] as const;

export type ChatRole = "user" | "assistant";

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[number];

export type ChatToolStatus = "running" | "done" | "error";

export type ChatToolUse = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  status: ChatToolStatus;
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  tools?: ChatToolUse[];
};

export type ChatTurn = {
  role: ChatRole;
  content: string;
};

export type ChatSession = {
  id: string;
  messages: ChatMessage[];
};

export type ChatErrorBody = {
  code: ChatErrorCode;
  message: string;
};

const MAX_MESSAGES = 30;
const MAX_MESSAGE_LENGTH = 8000;

export class ChatRequestError extends Error {
  readonly code: ChatErrorCode;

  constructor(code: ChatErrorCode, message: string) {
    super(message);
    this.name = "ChatRequestError";
    this.code = code;
  }
}

export function parseChatTurns(value: unknown): ChatTurn[] | null {
  if (!value || typeof value !== "object" || !("messages" in value)) return null;

  const messages = value.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return null;
  }

  const turns: ChatTurn[] = [];
  for (const item of messages) {
    if (!item || typeof item !== "object") return null;
    const role = "role" in item ? item.role : undefined;
    const content = "content" in item ? item.content : undefined;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;

    const text = content.trim();
    if (!text || text.length > MAX_MESSAGE_LENGTH) return null;
    turns.push({ role, content: text });
  }

  if (turns[turns.length - 1]?.role !== "user") return null;
  return turns;
}

export function parseMcpSessionIds(value: unknown) {
  if (!value || typeof value !== "object" || !("mcpSessionIds" in value)) return [];
  const ids = value.mcpSessionIds;
  if (!Array.isArray(ids)) return [];
  const sessionIds: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || sessionIds.includes(id)) continue;
    sessionIds.push(id);
    if (sessionIds.length >= 8) break;
  }
  return sessionIds;
}

export function readChatError(value: unknown): ChatRequestError | null {
  if (!value || typeof value !== "object") return null;
  const code = "code" in value ? value.code : undefined;
  const message = "message" in value ? value.message : undefined;
  if (typeof code !== "string" || !isChatErrorCode(code)) return null;
  if (typeof message !== "string" || message.length === 0 || message.length > 200) return null;
  return new ChatRequestError(code, message);
}

function isChatErrorCode(value: string): value is ChatErrorCode {
  return CHAT_ERROR_CODES.some((code) => code === value);
}

import { CHAT_STORAGE_KEY, type ChatMessage, type ChatSession, type ChatToolUse } from "@/lib/chat";
import { ensureAnonymousUser, getSupabase, isUuid, storageErrorMessage } from "@/lib/supabase";

const EMPTY_SESSION: ChatSession = { id: "", messages: [] };

export type ChatStorageSnapshot = {
  ready: boolean;
  error: string | null;
  session: ChatSession;
};

const INITIAL: ChatStorageSnapshot = { ready: false, error: null, session: EMPTY_SESSION };

let store = INITIAL;
let hydrated = false;
let dirty = false;
let savedFingerprint = "";
let pending: ChatSession | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

export function subscribeChatSession(listener: () => void) {
  listeners.add(listener);
  ensureHydrated();
  return () => {
    listeners.delete(listener);
  };
}

export function getChatStorageSnapshot() {
  return store;
}

export function getServerChatStorageSnapshot(): ChatStorageSnapshot {
  return INITIAL;
}

export function getChatSessionSnapshot(): ChatSession {
  return store.session;
}

export function replaceChatSession(next: ChatSession) {
  store = { ...store, session: next };
  if (!store.ready) {
    dirty = true;
    emit();
    return;
  }
  schedulePersist(next);
  emit();
}

function emit() {
  for (const listener of listeners) listener();
}

function ensureHydrated() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  window.addEventListener("pagehide", flushPending);
  void hydrate();
}

async function hydrate() {
  try {
    await ensureAnonymousUser();
    if (dirty) {
      const session = store.session.id ? store.session : { id: crypto.randomUUID(), messages: [] };
      store = { ready: true, error: null, session };
      emit();
      schedulePersist(session);
      return;
    }

    const remote = await loadRemote();
    const local = loadLocal();
    let session = remote;
    if (!session && local) {
      session = local;
      await writeSession(local);
    }
    if (remote || local) localStorage.removeItem(CHAT_STORAGE_KEY);
    if (!session) session = { id: crypto.randomUUID(), messages: [] };
    savedFingerprint = fingerprint(session);
    store = { ready: true, error: null, session };
  } catch (error) {
    store = {
      ready: true,
      error: storageErrorMessage(error),
      session: store.session.id ? store.session : { id: crypto.randomUUID(), messages: [] },
    };
  }
  emit();
}

async function loadRemote() {
  const { data, error } = await getSupabase().rpc("load_chat_session");
  if (error) throw error;
  if (data == null) return null;
  const session = parseStoredSession(data);
  if (!session) throw new Error("invalid session");
  return session;
}

function schedulePersist(session: ChatSession) {
  pending = session;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushPending, 300);
}

function flushPending() {
  if (timer) clearTimeout(timer);
  timer = null;
  const session = pending;
  pending = null;
  if (!session || !isUuid(session.id)) return;
  const encoded = fingerprint(session);
  if (encoded === savedFingerprint) return;
  chain = chain
    .then(async () => {
      await writeSession(session);
      savedFingerprint = encoded;
      if (store.error) {
        store = { ...store, error: null };
        emit();
      }
    })
    .catch((error: unknown) => {
      store = { ...store, error: storageErrorMessage(error) };
      emit();
    });
}

async function writeSession(session: ChatSession) {
  const { error } = await getSupabase().rpc("save_chat_session", {
    p_session_id: session.id,
    p_messages: persistedMessages(session),
  });
  if (error) throw error;
}

function fingerprint(session: ChatSession) {
  return JSON.stringify({ id: session.id, messages: persistedMessages(session) });
}

function persistedMessages(session: ChatSession) {
  return session.messages
    .filter((message) => message.content.trim().length > 0 || (message.tools?.length ?? 0) > 0)
    .map((message) => {
      const stored: { id: string; role: ChatMessage["role"]; content: string; tools?: ChatToolUse[] } = {
        id: message.id,
        role: message.role,
        content: message.content,
      };
      if (message.tools?.length) stored.tools = message.tools;
      return stored;
    });
}

function loadLocal(): ChatSession | null {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return null;
    return parseStoredSession(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function parseStoredSession(value: unknown): ChatSession | null {
  if (!value || typeof value !== "object") return null;
  const id = "id" in value ? value.id : undefined;
  const messages = "messages" in value ? value.messages : undefined;
  if (typeof id !== "string" || !isUuid(id) || !Array.isArray(messages)) return null;

  const parsed: ChatMessage[] = [];
  for (const item of messages) {
    if (!item || typeof item !== "object") return null;
    const messageId = "id" in item ? item.id : undefined;
    const role = "role" in item ? item.role : undefined;
    const content = "content" in item ? item.content : undefined;
    if (typeof messageId !== "string" || !isUuid(messageId)) return null;
    if (role !== "user" && role !== "assistant") return null;
    if (typeof content !== "string") return null;
    const tools = role === "assistant" ? readTools("tools" in item ? item.tools : undefined) : undefined;
    if (content.trim().length === 0 && !tools?.length) return null;
    parsed.push({ id: messageId, role, content, tools });
  }

  if (parsed.length === 0) return null;
  return { id, messages: parsed };
}

function readTools(value: unknown): ChatToolUse[] | undefined {
  if (value == null) return undefined;
  if (!Array.isArray(value)) return undefined;
  const tools: ChatToolUse[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const id = "id" in item && typeof item.id === "string" ? item.id : "";
    const name = "name" in item && typeof item.name === "string" ? item.name : "";
    const status = "status" in item ? item.status : undefined;
    const args = "arguments" in item ? item.arguments : undefined;
    if (!isUuid(id) || !name || (status !== "running" && status !== "done" && status !== "error")) continue;
    if (!args || typeof args !== "object" || Array.isArray(args)) continue;
    tools.push({ id, name, status, arguments: args as Record<string, unknown> });
  }
  return tools.length > 0 ? tools : undefined;
}

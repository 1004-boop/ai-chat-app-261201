import { CHAT_STORAGE_KEY, type ChatMessage, type ChatSession, type ChatToolUse } from "@/lib/chat";
import { getSupabase, isUuid, storageErrorMessage } from "@/lib/supabase";

const DEFAULT_TITLE = "새 대화";
const EMPTY_SESSION: ChatSession = { id: "", messages: [] };

export type ChatRoom = {
  id: string;
  title: string;
  updatedAt: string;
};

export type ChatStorageSnapshot = {
  ready: boolean;
  error: string | null;
  rooms: ChatRoom[];
  session: ChatSession;
};

const INITIAL: ChatStorageSnapshot = { ready: false, error: null, rooms: [], session: EMPTY_SESSION };

let store = INITIAL;
let hydrated = false;
let listening = false;
let generation = 0;
let savedFingerprint = "";
let pending: ChatSession | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

export function subscribeChatSession(listener: () => void) {
  listeners.add(listener);
  ensureHydrated();
  return () => listeners.delete(listener);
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

export function resetChatStorage() {
  generation += 1;
  hydrated = false;
  pending = null;
  savedFingerprint = "";
  if (timer) clearTimeout(timer);
  timer = null;
  store = INITIAL;
  emit();
}

export function replaceChatSession(next: ChatSession) {
  store = { ...store, session: next };
  if (!store.ready || !isUuid(next.id)) {
    emit();
    return;
  }
  schedulePersist(next);
  emit();
}

export function createChatRoom() {
  if (!store.ready) return;
  const id = crypto.randomUUID();
  const session: ChatSession = { id, messages: [] };
  const room: ChatRoom = { id, title: DEFAULT_TITLE, updatedAt: new Date().toISOString() };
  store = { ...store, error: null, rooms: [room, ...store.rooms], session };
  savedFingerprint = fingerprint(session);
  emit();
  enqueue(generation, async (gen) => {
    await writeSession(session, gen);
  });
}

export function selectChatRoom(id: string) {
  if (!store.ready || !isUuid(id) || store.session.id === id) return;
  flushPending();
  enqueue(generation, async (gen) => {
    const session = (await loadSession(id)) ?? { id, messages: [] };
    if (gen !== generation) return;
    store = { ...store, error: null, session };
    savedFingerprint = fingerprint(session);
    emit();
  });
}

export function deleteChatRoom(id: string) {
  if (!store.ready || !isUuid(id)) return;
  flushPending();
  enqueue(generation, async (gen) => {
    const { error } = await getSupabase().rpc("delete_chat_session", { p_session_id: id });
    if (error) throw error;
    if (gen !== generation) return;
    const rooms = store.rooms.filter((room) => room.id !== id);
    let session = store.session;
    if (session.id === id) {
      const next = rooms[0];
      session = next ? ((await loadSession(next.id)) ?? { id: next.id, messages: [] }) : EMPTY_SESSION;
    }
    if (gen !== generation) return;
    store = { ...store, error: null, rooms, session };
    savedFingerprint = fingerprint(session);
    emit();
  });
}

function enqueue(gen: number, task: (gen: number) => Promise<void>) {
  chain = chain
    .then(async () => {
      if (gen !== generation) return;
      await task(gen);
    })
    .catch((error: unknown) => {
      if (gen !== generation) return;
      store = { ...store, error: storageErrorMessage(error) };
      emit();
    });
}

function emit() {
  for (const listener of listeners) listener();
}

function ensureHydrated() {
  if (typeof window === "undefined") return;
  if (!listening) {
    listening = true;
    window.addEventListener("pagehide", flushPending);
  }
  if (hydrated) return;
  hydrated = true;
  void hydrate();
}

async function hydrate() {
  const gen = generation;
  try {
    let rooms = await loadRooms();
    if (gen !== generation) return;
    const local = loadLocal();
    if (rooms.length === 0 && local) {
      await writeSession(local, gen);
      if (gen !== generation) return;
      rooms = await loadRooms();
    }
    if (gen !== generation) return;
    if (rooms.length > 0 || local) localStorage.removeItem(CHAT_STORAGE_KEY);
    const session = rooms[0] ? ((await loadSession(rooms[0].id)) ?? { id: rooms[0].id, messages: [] }) : EMPTY_SESSION;
    if (gen !== generation) return;
    savedFingerprint = fingerprint(session);
    store = { ready: true, error: null, rooms, session };
  } catch (error) {
    if (gen !== generation) return;
    store = { ready: true, error: storageErrorMessage(error), rooms: [], session: EMPTY_SESSION };
  }
  emit();
}

async function loadRooms() {
  const { data, error } = await getSupabase().rpc("load_chat_rooms");
  if (error) throw error;
  return parseRooms(data);
}

async function loadSession(id: string) {
  const { data, error } = await getSupabase().rpc("load_chat_session", { p_session_id: id });
  if (error) throw error;
  if (data == null) return null;
  const session = parseStoredSession(data, true);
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
  const gen = generation;
  enqueue(gen, async () => {
    await writeSession(session, gen);
    if (gen !== generation) return;
    savedFingerprint = encoded;
    if (store.error) {
      store = { ...store, error: null };
      emit();
    }
  });
}

async function writeSession(session: ChatSession, gen: number) {
  const hint = titleHint(session);
  const { error } = await getSupabase().rpc("save_chat_session", {
    p_session_id: session.id,
    p_messages: persistedMessages(session),
    p_title: hint,
  });
  if (error) throw error;
  if (gen !== generation) return;
  const existing = store.rooms.find((room) => room.id === session.id);
  const room: ChatRoom = {
    id: session.id,
    title: hint ?? existing?.title ?? DEFAULT_TITLE,
    updatedAt: new Date().toISOString(),
  };
  store = { ...store, rooms: [room, ...store.rooms.filter((item) => item.id !== session.id)] };
  emit();
}

function titleHint(session: ChatSession) {
  const existing = store.rooms.find((room) => room.id === session.id)?.title;
  if (existing && existing !== DEFAULT_TITLE) return null;
  const first = persistedMessages(session).find((message) => message.role === "user" && message.content.trim());
  if (!first) return null;
  return first.content.trim().slice(0, 40);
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
    return parseStoredSession(JSON.parse(raw) as unknown, false);
  } catch {
    return null;
  }
}

function parseRooms(value: unknown): ChatRoom[] {
  if (!Array.isArray(value)) throw new Error("invalid rooms");
  const rooms: ChatRoom[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const id = "id" in item && typeof item.id === "string" ? item.id : "";
    const title = "title" in item && typeof item.title === "string" ? item.title : "";
    const updatedAt = "updated_at" in item && typeof item.updated_at === "string" ? item.updated_at : "";
    if (!isUuid(id) || !title.trim()) continue;
    rooms.push({ id, title, updatedAt });
  }
  return rooms;
}

function parseStoredSession(value: unknown, allowEmpty: boolean): ChatSession | null {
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

  if (!allowEmpty && parsed.length === 0) return null;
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

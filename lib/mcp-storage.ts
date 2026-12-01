import { asDisconnected, type InspectorServer, type McpServerConfig } from "@/lib/mcp-inspector";
import { getSupabase, isUuid, storageErrorMessage } from "@/lib/supabase";

export const MCP_STORAGE_KEY = "ai-chat-mcp-servers";

type StoredServer = {
  id: string;
  name: string;
  transport: McpServerConfig["transport"];
  command: string;
  args: string[];
  url: string;
};

export type McpStorageSnapshot = {
  ready: boolean;
  error: string | null;
  servers: InspectorServer[];
  selectedId: string | null;
};

const INITIAL: McpStorageSnapshot = { ready: false, error: null, servers: [], selectedId: null };

let store = INITIAL;
let hydrated = false;
let listening = false;
let generation = 0;
let dirty = false;
let savedFingerprint = "";
let pending: StoredServer[] | null = null;
let pendingFingerprint = "";
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

export function subscribeMcpServers(listener: () => void) {
  listeners.add(listener);
  ensureHydrated();
  return () => listeners.delete(listener);
}

export function getMcpSnapshot() {
  return store;
}

export function getServerMcpSnapshot(): McpStorageSnapshot {
  return INITIAL;
}

export function resetMcpStorage() {
  generation += 1;
  hydrated = false;
  dirty = false;
  pending = null;
  pendingFingerprint = "";
  savedFingerprint = "";
  if (timer) clearTimeout(timer);
  timer = null;
  store = INITIAL;
  emit();
}

export function replaceMcpServers(servers: InspectorServer[], selectedId: string | null) {
  store = { ...store, servers, selectedId };
  if (!store.ready) {
    dirty = true;
    emit();
    return;
  }
  schedulePersist();
  emit();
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
    if (dirty) {
      if (gen !== generation) return;
      store = { ...store, ready: true, error: null };
      emit();
      schedulePersist();
      return;
    }

    const remote = await loadRemote();
    if (gen !== generation) return;
    const local = loadLocal();
    let servers = remote;
    if (remote.length === 0 && local.length > 0) {
      await writeServers(storedOf(local));
      if (gen !== generation) return;
      servers = local;
    }
    if (gen !== generation) return;
    if (remote.length > 0 || local.length > 0 || localStorage.getItem(MCP_STORAGE_KEY)) {
      localStorage.removeItem(MCP_STORAGE_KEY);
    }
    savedFingerprint = JSON.stringify(storedOf(servers));
    store = { ready: true, error: null, servers, selectedId: servers[0]?.id ?? null };
  } catch (error) {
    if (gen !== generation) return;
    store = { ...store, ready: true, error: storageErrorMessage(error) };
  }
  emit();
}

async function loadRemote() {
  const { data, error } = await getSupabase().rpc("load_mcp_servers");
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error("invalid servers");
  const servers: InspectorServer[] = [];
  for (const item of data) {
    const config = parseServer(item);
    if (config) servers.push(asDisconnected(config));
  }
  return servers;
}

function schedulePersist() {
  const payload = storedOf(store.servers);
  const encoded = JSON.stringify(payload);
  if (encoded === savedFingerprint) return;
  pending = payload;
  pendingFingerprint = encoded;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushPending, 300);
}

function flushPending() {
  if (timer) clearTimeout(timer);
  timer = null;
  const payload = pending;
  const encoded = pendingFingerprint;
  pending = null;
  if (!payload || encoded === savedFingerprint) return;
  const gen = generation;
  chain = chain
    .then(async () => {
      if (gen !== generation) return;
      await writeServers(payload);
      if (gen !== generation) return;
      savedFingerprint = encoded;
      if (store.error) {
        store = { ...store, error: null };
        emit();
      }
    })
    .catch((error: unknown) => {
      if (gen !== generation) return;
      store = { ...store, error: storageErrorMessage(error) };
      emit();
    });
}

async function writeServers(servers: StoredServer[]) {
  const { error } = await getSupabase().rpc("save_mcp_servers", { p_servers: servers });
  if (error) throw error;
}

function storedOf(servers: InspectorServer[]): StoredServer[] {
  return servers.map(({ id, name, transport, command, args, url }) => ({
    id,
    name,
    transport,
    command,
    args,
    url,
  }));
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(MCP_STORAGE_KEY);
    if (!raw) return [];
    return parseStored(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function parseStored(value: unknown) {
  if (!value || typeof value !== "object" || !("servers" in value) || !Array.isArray(value.servers)) return [];
  const servers: InspectorServer[] = [];
  for (const item of value.servers) {
    const config = parseServer(item);
    if (config) servers.push(asDisconnected(config));
  }
  return servers;
}

function parseServer(value: unknown): McpServerConfig | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const id = readString(record, "id");
  const name = readString(record, "name");
  const transport = readString(record, "transport");
  const command = readString(record, "command") ?? "";
  const url = readString(record, "url") ?? "";
  const args = readStringList(record, "args");
  if (!id || !isUuid(id) || !name || (transport !== "stdio" && transport !== "streamable-http") || !args) return null;
  return { id, name, transport, command, args, env: [], url, headers: [] };
}

function readString(value: Record<string, unknown>, key: string) {
  const item = value[key];
  return typeof item === "string" && item.trim() ? item : null;
}

function readStringList(value: Record<string, unknown>, key: string) {
  const item = value[key];
  if (!Array.isArray(item) || item.some((entry) => typeof entry !== "string")) return null;
  return item as string[];
}

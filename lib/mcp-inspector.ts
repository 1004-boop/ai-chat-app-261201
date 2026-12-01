export type McpTransport = "stdio" | "streamable-http";

export type McpPair = {
  key: string;
  value: string;
};

export type McpServerConfig = {
  id: string;
  name: string;
  transport: McpTransport;
  command: string;
  args: string[];
  env: McpPair[];
  url: string;
  headers: McpPair[];
};

export type McpConnectionStatus = "disconnected" | "connecting" | "connected" | "error";

export type InspectorServer = McpServerConfig & {
  status: McpConnectionStatus;
  sessionId: string | null;
  catalog: McpCatalog;
  error: string | null;
};

export type McpSessionConfig = {
  transport: McpTransport;
  command: string;
  args: string[];
  env: McpPair[];
  url: string;
  headers: McpPair[];
};

export type ServerFormValues = {
  name: string;
  transport: McpTransport;
  command: string;
  argsText: string;
  env: Array<McpPair & { id: string }>;
  url: string;
  headers: Array<McpPair & { id: string }>;
};

export type McpToolPreview = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpResourcePreview = {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
};

export type McpPromptArgument = {
  name: string;
  description: string;
  required: boolean;
};

export type McpPromptPreview = {
  name: string;
  description: string;
  arguments: McpPromptArgument[];
};

export type McpCatalog = {
  tools: McpToolPreview[];
  resources: McpResourcePreview[];
  prompts: McpPromptPreview[];
};

export const EMPTY_CATALOG: McpCatalog = { tools: [], resources: [], prompts: [] };

export function asDisconnected(config: McpServerConfig): InspectorServer {
  return { ...config, status: "disconnected", sessionId: null, catalog: EMPTY_CATALOG, error: null };
}

export function transportLabel(transport: McpTransport) {
  return transport === "stdio" ? "STDIO" : "Streamable HTTP";
}

export function serverSummary(server: McpServerConfig) {
  if (server.transport === "stdio") return [server.command, ...server.args].filter(Boolean).join(" ");
  return server.url;
}

export function emptyServerForm(): ServerFormValues {
  return { name: "", transport: "stdio", command: "", argsText: "", env: [], url: "", headers: [] };
}

export function formFromServer(server: McpServerConfig): ServerFormValues {
  return {
    name: server.name,
    transport: server.transport,
    command: server.command,
    argsText: server.args.join("\n"),
    env: server.env.map((pair) => ({ ...pair, id: crypto.randomUUID() })),
    url: server.url,
    headers: server.headers.map((pair) => ({ ...pair, id: crypto.randomUUID() })),
  };
}

export function validateServerForm(
  values: ServerFormValues,
  servers: InspectorServer[],
  editingId?: string,
) {
  const name = values.name.trim();
  if (!name) return "이름을 입력하세요.";
  if (servers.some((server) => server.id !== editingId && server.name === name)) {
    return "같은 이름의 서버가 있습니다.";
  }
  if (values.transport === "stdio") {
    if (!values.command.trim()) return "명령을 입력하세요.";
  } else {
    const urlError = validateHttpUrl(values.url);
    if (urlError) return urlError;
  }
  const pairs = values.transport === "stdio" ? values.env : values.headers;
  const label = values.transport === "stdio" ? "환경 변수" : "헤더";
  return validatePairs(pairs, label);
}

export function configFromForm(values: ServerFormValues, id: string): McpServerConfig {
  const pairs = (values.transport === "stdio" ? values.env : values.headers).filter((pair) => pair.key.trim());
  return {
    id,
    name: values.name.trim(),
    transport: values.transport,
    command: values.transport === "stdio" ? values.command.trim() : "",
    args:
      values.transport === "stdio"
        ? values.argsText
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        : [],
    env: values.transport === "stdio" ? pairs.map(({ key, value }) => ({ key: key.trim(), value })) : [],
    url: values.transport === "streamable-http" ? values.url.trim() : "",
    headers: values.transport === "streamable-http" ? pairs.map(({ key, value }) => ({ key: key.trim(), value })) : [],
  };
}

export function exportConfig(servers: InspectorServer[]) {
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    if (server.transport === "stdio") {
      const entry: Record<string, unknown> = {
        transport: "stdio",
        command: server.command,
        args: server.args,
      };
      const env = pairsToRecord(server.env);
      if (env) entry.env = env;
      mcpServers[server.name] = entry;
    } else {
      const entry: Record<string, unknown> = {
        transport: "streamable-http",
        url: server.url,
      };
      const headers = pairsToRecord(server.headers);
      if (headers) entry.headers = headers;
      mcpServers[server.name] = entry;
    }
  }
  return JSON.stringify({ mcpServers }, null, 2);
}

export function importConfig(text: string): { ok: true; servers: McpServerConfig[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSON 형식이 아닙니다." };
  }
  try {
    return { ok: true, servers: readServers(parsed) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "설정을 읽지 못했습니다." };
  }
}

export function exampleArguments(schema: Record<string, unknown>) {
  const properties = schema.properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return "{}";
  const example: Record<string, string> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (value && typeof value === "object" && "type" in value && value.type === "string") example[key] = "";
  }
  return JSON.stringify(example, null, 2);
}

function validateHttpUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "URL을 입력하세요.";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "URL은 http 또는 https여야 합니다.";
  } catch {
    return "URL 형식이 올바르지 않습니다.";
  }
  return null;
}

function validatePairs(pairs: McpPair[], label: string) {
  const seen = new Set<string>();
  for (const pair of pairs) {
    const key = pair.key.trim();
    if (!key && !pair.value.trim()) continue;
    if (!key) return `${label} 이름을 입력하세요.`;
    if (seen.has(key)) return `${label} 이름이 중복됩니다.`;
    seen.add(key);
  }
  return null;
}

function pairsToRecord(pairs: McpPair[]) {
  const entries = pairs.filter((pair) => pair.key.trim());
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries.map((pair) => [pair.key.trim(), pair.value]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readServers(value: unknown): McpServerConfig[] {
  if (!isRecord(value)) throw new Error("mcpServers 객체가 있는 JSON이어야 합니다.");
  const mcpServers = value.mcpServers;
  if (!isRecord(mcpServers)) throw new Error("mcpServers 객체가 있는 JSON이어야 합니다.");
  const names = Object.keys(mcpServers);
  const servers = names.map((name) => readServer(name, mcpServers[name]));
  const seen = new Set<string>();
  for (const server of servers) {
    if (seen.has(server.name)) throw new Error(`"${server.name}" 이름이 파일 안에서 중복됩니다.`);
    seen.add(server.name);
  }
  return servers;
}

function readServer(name: string, entry: unknown): McpServerConfig {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("서버 이름이 비어 있습니다.");
  if (!isRecord(entry)) throw new Error(`"${trimmed}" 설정이 객체가 아닙니다.`);
  const transport = readTransport(trimmed, entry);
  if (transport === "stdio") {
    return {
      id: crypto.randomUUID(),
      name: trimmed,
      transport,
      command: readCommand(trimmed, entry.command),
      args: readArgs(trimmed, entry.args),
      env: readPairs(trimmed, entry.env, "env"),
      url: "",
      headers: [],
    };
  }
  return {
    id: crypto.randomUUID(),
    name: trimmed,
    transport,
    command: "",
    args: [],
    env: [],
    url: readUrl(trimmed, entry.url),
    headers: readPairs(trimmed, entry.headers, "headers"),
  };
}

function readTransport(name: string, entry: Record<string, unknown>): McpTransport {
  const raw = entry.transport ?? entry.type;
  if (typeof raw === "string" && raw.trim()) {
    const value = raw.trim().toLowerCase();
    if (value === "stdio") return "stdio";
    if (value === "streamable-http" || value === "streamable_http" || value === "http") return "streamable-http";
    throw new Error(`"${name}"의 transport는 stdio 또는 streamable-http여야 합니다.`);
  }
  const hasCommand = typeof entry.command === "string" && entry.command.trim().length > 0;
  const hasUrl = typeof entry.url === "string" && entry.url.trim().length > 0;
  if (hasCommand && hasUrl) throw new Error(`"${name}"에 command와 url이 함께 있습니다. transport를 지정하세요.`);
  if (hasCommand) return "stdio";
  if (hasUrl) return "streamable-http";
  throw new Error(`"${name}"에 command 또는 url이 필요합니다.`);
}

function readCommand(name: string, value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`"${name}"의 command가 필요합니다.`);
  return value.trim();
}

function readArgs(name: string, value: unknown) {
  if (value === undefined) return [];
  if (typeof value === "string") return value.split(/\s+/).filter(Boolean);
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`"${name}"의 args는 문자열 배열이어야 합니다.`);
  }
  return value;
}

function readUrl(name: string, value: unknown) {
  if (typeof value !== "string") throw new Error(`"${name}"의 url이 필요합니다.`);
  const error = validateHttpUrl(value);
  if (error) throw new Error(`"${name}"의 ${error}`);
  return value.trim();
}

export function readSessionConfig(value: unknown): { ok: true; config: McpSessionConfig } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: "요청 형식이 올바르지 않습니다." };
  const transport = value.transport;
  if (transport !== "stdio" && transport !== "streamable-http") {
    return { ok: false, error: "transport는 stdio 또는 streamable-http여야 합니다." };
  }
  if (transport === "stdio") {
    if (typeof value.command !== "string" || !value.command.trim() || value.command.trim().length > 300) {
      return { ok: false, error: "명령을 입력하세요." };
    }
    const args = readBoundedArgs(value.args);
    if (typeof args === "string") return { ok: false, error: args };
    const env = readBoundedPairs(value.env, "환경 변수");
    if (typeof env === "string") return { ok: false, error: env };
    return { ok: true, config: { transport, command: value.command.trim(), args, env, url: "", headers: [] } };
  }
  if (typeof value.url !== "string") return { ok: false, error: "URL을 입력하세요." };
  const urlError = validateHttpUrl(value.url);
  if (urlError) return { ok: false, error: urlError };
  const headers = readBoundedPairs(value.headers, "헤더");
  if (typeof headers === "string") return { ok: false, error: headers };
  return { ok: true, config: { transport, command: "", args: [], env: [], url: value.url.trim(), headers } };
}

function readBoundedArgs(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32 || value.some((item) => typeof item !== "string" || item.length > 500)) {
    return "인수는 짧은 문자열 목록이어야 합니다.";
  }
  return value;
}

function readBoundedPairs(value: unknown, label: string) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) return `${label} 항목이 너무 많습니다.`;
  const pairs: McpPair[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.key !== "string" || typeof item.value !== "string") {
      return `${label} 형식이 올바르지 않습니다.`;
    }
    const key = item.key.trim();
    if (!key) continue;
    if (key.length > 128 || item.value.length > 4000) return `${label} 값이 너무 깁니다.`;
    pairs.push({ key, value: item.value });
  }
  return pairs;
}

function readPairs(name: string, value: unknown, field: string) {
  if (value === undefined) return [];
  if (!isRecord(value)) throw new Error(`"${name}"의 ${field}는 객체여야 합니다.`);
  return Object.entries(value).map(([key, item]) => {
    if (typeof item !== "string") throw new Error(`"${name}"의 ${field}.${key}는 문자열이어야 합니다.`);
    return { key, value: item };
  });
}

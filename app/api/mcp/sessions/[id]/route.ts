import { callMcpTool, closeMcpSession, getMcpPrompt, readMcpResource } from "@/lib/mcp-session";
import { isAbortError, mcpFailure, rejectRemote } from "@/lib/mcp-route";

export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const remote = rejectRemote(request);
  if (remote) return remote;
  const { id } = await context.params;
  await closeMcpSession(id);
  return new Response(null, { status: 204 });
}

export async function POST(request: Request, context: RouteContext) {
  const remote = rejectRemote(request);
  if (remote) return remote;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ code: "invalid_request", message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const action = readAction(body);
  if (!action) return Response.json({ code: "invalid_request", message: "요청 형식이 올바르지 않습니다." }, { status: 400 });

  try {
    if (action.action === "tool") return Response.json(await callMcpTool(id, action.name, action.arguments, request.signal));
    if (action.action === "resource") return Response.json(await readMcpResource(id, action.uri, request.signal));
    return Response.json(await getMcpPrompt(id, action.name, action.arguments, request.signal));
  } catch (error) {
    if (request.signal.aborted || isAbortError(error)) return new Response(null, { status: 499 });
    return mcpFailure(error);
  }
}

type McpAction =
  | { action: "tool"; name: string; arguments: Record<string, unknown> }
  | { action: "resource"; uri: string }
  | { action: "prompt"; name: string; arguments: Record<string, string> };

function readAction(value: unknown): McpAction | null {
  if (!value || typeof value !== "object") return null;
  const action = "action" in value ? value.action : undefined;
  if (action === "tool") {
    const name = "name" in value ? value.name : undefined;
    const args = "arguments" in value ? value.arguments : undefined;
    if (typeof name !== "string" || !name.trim() || !isObject(args)) return null;
    return { action, name: name.trim(), arguments: args };
  }
  if (action === "resource") {
    const uri = "uri" in value ? value.uri : undefined;
    if (typeof uri !== "string" || !uri.trim()) return null;
    return { action, uri: uri.trim() };
  }
  if (action === "prompt") {
    const name = "name" in value ? value.name : undefined;
    const args = "arguments" in value ? value.arguments : undefined;
    if (typeof name !== "string" || !name.trim() || !isStringRecord(args)) return null;
    return { action, name: name.trim(), arguments: args };
  }
  return null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isObject(value)) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

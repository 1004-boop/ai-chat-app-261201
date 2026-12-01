import { McpSessionError } from "@/lib/mcp-session";

export function rejectRemote(request: Request) {
  const host = request.headers.get("host") ?? "";
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  const name = hostname.toLowerCase();
  if (name === "localhost" || name === "127.0.0.1" || name === "::1") return null;
  return Response.json(
    { code: "unavailable", message: "이 주소에서는 MCP 서버에 연결할 수 없습니다." },
    { status: 403 },
  );
}

export function mcpFailure(error: unknown) {
  if (error instanceof McpSessionError) {
    return Response.json({ code: error.code, message: error.message }, { status: error.status });
  }
  console.error("mcp route failed", error instanceof Error ? error.name : "unknown");
  return Response.json(
    { code: "upstream", message: "요청을 처리하지 못했습니다. 다시 시도하세요." },
    { status: 502 },
  );
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}
